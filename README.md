# Diário de Estrada

Aplicação mobile-first para registrar viagens a partir de pontos reais do GPS. O MVP acompanha uma viagem em primeiro plano, mantém pontos offline no IndexedDB, calcula métricas e paradas no backend, persiste o trajeto no PostGIS e apresenta mapa, histórico, timeline e resumo factual.

## Executar com Docker

Para operar a versão web, basta Docker Engine com Docker Compose v2. Não é necessário instalar Node, PostgreSQL ou Nginx no host.

1. Crie a configuração local e troque a senha de exemplo:

   ```bash
   cp .env.example .env
   ```

2. Construa e inicie banco, migrations, API e web:

   ```bash
   docker compose up -d --build
   ```

3. Confirme a saúde dos serviços:

   ```bash
   docker compose ps
   curl --fail http://localhost:3000/health/live
   curl --fail http://localhost:3000/health/ready
   curl --fail http://localhost:4310/health
   ```

4. Abra `http://localhost:4310`, permita localização e mantenha a tela da viagem aberta durante a captura web.

O serviço `migrate` executa antes da API, com lock consultivo e migrations SQL incrementais em `infra/database/migrations`. Arquivos já aplicados têm checksum verificado e não devem ser alterados; uma nova mudança de schema deve ser outro arquivo. Para reaplicar apenas migrations pendentes:

```bash
docker compose run --rm migrate
```

Para parar sem apagar dados, use `docker compose down`. O comando `docker compose down -v` também remove o volume local do PostGIS e apaga todas as viagens; use-o somente quando esse descarte for intencional.

### Portas e ambiente

| Serviço            | Porta host | Motivo                                                              |
| ------------------ | ---------: | ------------------------------------------------------------------- |
| Web/Nginx          |     `4310` | porta livre verificada em 2026-08-10; encaminha `/api` internamente |
| Fastify API        |     `3000` | endpoint direto para saúde e diagnóstico                            |
| PostgreSQL/PostGIS |     `5432` | porta padrão, útil para inspeção local                              |

As portas podem ser substituídas por `WEB_PORT`, `API_PORT` e `POSTGRES_PORT`. Os valores anteriores foram escolhidos porque `5173`, `4200` e `5434` já estavam ocupados na inspeção inicial; valide disponibilidade em outro host.

O `.env.example` documenta unidades e defaults. Copie-o para `.env`, defina uma senha local não trivial e nunca versione `.env`, URLs com credenciais ou segredos. No Compose, `DATABASE_URL` é montada a partir de `POSTGRES_USER`, `POSTGRES_PASSWORD` e `POSTGRES_DB`. Para desenvolvimento web fora do container, `VITE_API_URL` aponta para a API; a imagem web usa `/api/v1` no mesmo origin via Nginx.

## Fluxo e arquitetura

```text
Geolocation web/Capacitor
          ↓
LocationProvider → fila IndexedDB → cliente HTTP tipado
                                      ↓
React mobile ← snapshot aceito ← Fastify → regras puras de métricas/paradas
                                      ↓
                              PostgreSQL + PostGIS
```

- `apps/web`: React, React Query, Leaflet, fila local durável, temas e providers de localização.
- `apps/api`: Fastify, casos de uso, regras determinísticas e repositório SQL explícito.
- `packages/shared`: schemas Zod e contratos de transporte compartilhados.
- `infra/database/migrations`: schema PostGIS e usuário de demonstração do MVP.
- `tests/browser`: aceitação mobile Playwright contra Nginx, API e banco reais.
- `.specs/features/trip-tracking-mvp`: requisitos, decisões, desenho, tarefas e evidências.

O destino é informado como nome de lugar ou endereço, sem latitude/longitude manual, e guardado para a busca textual do Waze. Ele não gera uma rota dentro do app; a polilinha, as métricas e o resumo usam somente pontos aceitos pela API. O MVP usa um usuário de demonstração fixo e não representa autenticação real.

### Regras de GPS e métricas

- Captura padrão: amostra a cada `10.000 ms`, deslocamento mínimo configurado de `10 m` e accuracy máxima de `50 m`.
- A API rejeita coordenadas inválidas, timestamps regressivos, baixa precisão e velocidade derivada acima de `60 m/s`; não corrige nem interpola trajetos.
- Distância: soma de Haversine dos segmentos entre pontos válidos consecutivos.
- Duração total: diferença entre o primeiro e o último timestamp aceitos.
- Parada: pontos dentro de raio de `35 m`, com velocidade de até `1,5 m/s`, por pelo menos `180.000 ms`.
- Tempo parado: soma das paradas; tempo em movimento: duração total menos tempo parado.
- Velocidade média: distância dividida pelo tempo em movimento. A máxima usa velocidade GPS válida ou, quando ausente, a maior velocidade derivada válida.
- Resumo: texto determinístico `deterministic-v1` gerado apenas com fatos calculados e disponíveis.

### Nota gerada por IA

Ao finalizar, o app pode gravar uma nota curta ao lado do resumo determinístico — nunca no lugar dele. Ela é opcional: sem chave de provedor a nota simplesmente não existe e todo o resto funciona igual. Dois provedores são suportados, `DEEPSEEK_API_KEY` (com `DEEPSEEK_MODEL`, padrão `deepseek-v4-pro`) e `ANTHROPIC_API_KEY`; o DeepSeek tem precedência quando ambos estão definidos.

O modelo **não recebe coordenadas nem números crus**, só os valores já formatados pelo servidor (`12,04 km`, `8 min`, `24%`). Ele recombina essas strings em prosa. Depois, `narrativeQuotesOnlyKnownFacts` extrai todo número do texto gerado e confere se cada um estava na entrada; se não estava, a nota é **descartada**, nunca corrigida. Há uma segunda tentativa e então desiste.

A geração acontece **depois** da viagem estar salva e nunca é aguardada: finalizar não pode depender de um serviço de terceiro estar de pé ou rápido. Se falhar, o campo fica nulo.

Os modelos DeepSeek v4 raciocinam antes de responder e cobram esse raciocínio como tokens de saída, então um orçamento dimensionado para uma nota de 45 palavras volta **vazio** — o teto de 2000 tokens existe por isso, não por generosidade.

### Combustível

Nenhum sensor mede consumo, então o valor é **estimado** e o texto diz isso. A conta usa a trilha registrada e as constantes que só o motorista sabe, gravadas em `/vehicle-profile`: km/L na cidade, km/L na estrada, litros/hora parado e preço do litro.

Cada trecho entre dois pontos aceitos é cobrado pelo seu próprio regime, porque uma média da viagem esconderia justamente a diferença que torna o número útil: até `1,5 m/s` o trecho queima combustível sem percorrer distância e entra como marcha lenta; de `16,667 m/s` (60 km/h) para cima usa o consumo de estrada; entre os dois, o de cidade.

O resultado é congelado na viagem ao finalizar, preço incluído — corrigir o preço da bomba amanhã não reescreve o que as viagens do mês passado custaram. Viagem finalizada antes de existir perfil fica sem estimativa, o que é diferente de uma viagem que não gastou nada.

Cada ponto leva um `clientPointId`. Reenvios idênticos são idempotentes; payload divergente ou ordem inválida produz conflito sem alterar a trilha. A finalização também é idempotente e recalcula/persiste métricas, paradas e resumo em transação.

## API

Base direta: `http://localhost:3000/api/v1`. Pelo frontend: `http://localhost:4310/api/v1`.

| Método | Rota                         | Resultado                                             |
| ------ | ---------------------------- | ----------------------------------------------------- |
| `POST` | `/trips`                     | cria viagem ativa com o primeiro ponto real           |
| `GET`  | `/trips/active`              | snapshot ativo ou `204`                               |
| `POST` | `/trips/:id/locations`       | ingere lote ordenado e idempotente, máximo 100 pontos |
| `POST` | `/trips/:id/finish`          | finaliza e retorna o detalhe persistido               |
| `POST` | `/trips/:id/cancel`          | descarta a viagem ativa e seus pontos, devolve `204`  |
| `POST` | `/auth/register`             | cria a conta e devolve token e dados                  |
| `POST` | `/auth/login`                | autentica e devolve token e dados                     |
| `GET`  | `/auth/me`                   | conta do token apresentado                            |
| `GET`  | `/vehicle-profile`           | consumo e preço configurados, ou `204`                |
| `PUT`  | `/vehicle-profile`           | grava consumo e preço do combustível                  |
| `GET`  | `/trips?limit=20&cursor=...` | histórico finalizado, mais recente primeiro           |
| `GET`  | `/trips/:id`                 | detalhe com pontos, métricas, paradas e resumo        |

Saúde: `GET /health/live` verifica o processo; `GET /health/ready` consulta `PostGIS_Version()` e devolve `503` quando o banco não está disponível. Erros da API possuem código estável e `requestId`.

## Desenvolvimento e testes

Node 20 e npm 10 são opcionais para desenvolvimento local. Não há dependências globais: use os scripts do workspace.

```bash
npm ci
npm run check
npm run build
npm run test:unit -w @trip/web
npm run test:unit -w @trip/api
```

Os testes de integração da API exigem PostGIS e recriam dados de teste. Use um banco dedicado, nunca um banco com dados importantes:

```bash
docker run --rm -d --name trip-test-postgis \
  -e POSTGRES_PASSWORD=test \
  -e POSTGRES_DB=trip_test \
  -p 55432:5432 \
  postgis/postgis:16-3.4
docker exec trip-test-postgis pg_isready -U postgres -d trip_test
TEST_DATABASE_URL=postgresql://postgres:test@127.0.0.1:55432/trip_test npm run test:all -w @trip/api
docker stop trip-test-postgis
```

O gate de navegador usa o perfil Compose, viewport Pixel 7 e controles reais de geolocation/offline. Com a stack saudável e `npm ci` já executado:

```bash
docker compose --profile test run --rm e2e npm run test:e2e
```

Ele cobre início, captura e persistência de pontos, viagem ativa, finalização, histórico/detalhe, GPS negado, fila offline/reenvio, URL exata do Waze e persistência do tema escuro. O runner compartilha a rede do Nginx e usa `http://localhost:8080`, pois Geolocation do navegador exige uma origem confiável.

## Segurança e privacidade

- Banco, API e configuração vêm de variáveis de ambiente; nenhum segredo deve entrar no bundle web ou no projeto Android.
- API e Nginx rodam em imagens como usuários não-root.
- Fastify aplica Helmet, CORS configurável, limite padrão de 60 requisições por minuto por IP e lote máximo de 100 pontos.
- Logs JSON incluem `requestId`, evento e motivo de rejeição, mas redigem authorization, cookies e URL do banco; coordenadas completas não entram no log normal.
- A fila IndexedDB é durável no dispositivo, porém o MVP não implementa exclusão, expiração nem criptografia própria. Defina uma política de dados antes de produção.
- Cada conta só enxerga os próprios dados. Toda rota de viagem e de veículo exige `Authorization: Bearer <token>`; operações por `tripId` conferem o dono e respondem `404` para viagem alheia, nunca `403`, porque um `403` confirmaria que o id existe.
- Senhas usam `scrypt` do próprio Node, com os parâmetros de custo gravados dentro do hash para poderem ser elevados sem invalidar as senhas existentes. `JWT_SECRET` assina as sessões: trocá-lo desconecta todo mundo, que é justamente a alavanca de emergência.
- Entrar e registrar têm limite próprio (`AUTH_RATE_LIMIT_MAX`, padrão 10/min), porque o limite global controla tráfego, não tentativa de adivinhação. Senha errada e e-mail inexistente devolvem a mesma resposta, e o endereço inexistente ainda paga o custo de uma verificação para não ser mensuravelmente mais rápido.
- Ainda não há recuperação de senha: não existe servidor de e-mail no projeto.
- Tiles OpenStreetMap e Waze são dependências externas. Falha de tiles não interrompe captura/métricas, e abrir o Waze não muda o estado da viagem.

## Android com Capacitor

O scaffold está em `apps/web/android`, usa `br.com.diariodeestrada.app` e copia o build Vite de `dist`. Para desenvolvimento nativo, instale Node 20/npm 10, JDK compatível, Android Studio e o Android SDK; depois:

```bash
npm ci
npm run cap:sync -w @trip/web
npm run cap:open -w @trip/web
```

Não instale o Capacitor globalmente. Em dispositivo/emulador, defina `VITE_API_URL` para um endpoint HTTPS alcançável antes do build; `localhost` no Android aponta para o próprio aparelho.

#### Gerar o APK sem instalar o SDK

`infra/android/` traz o toolchain em container — JDK 17 da Temurin, Node 20 e o Android SDK vindo de `dl.google.com` — para que o APK saia com Docker como único pré-requisito, igual ao resto do projeto:

```bash
./infra/android/build-apk.sh
```

O script constrói a imagem, roda `npm run build`, `cap sync` e `assembleDebug` dentro dela, e copia o resultado para `artifacts/diario-de-estrada-<versionName>-debug.apk`, imprimindo o SHA-256 e a API compilada. O nome vem do `versionName` em `apps/web/android/app/build.gradle`, então suba a versão antes de gerar um APK novo.

A primeira execução baixa alguns GB; as seguintes reaproveitam a imagem e o volume `diario-de-estrada-gradle`. O container roda com o UID do host, então nada volta pertencendo ao root. `API_URL` troca o endpoint compilado e precisa ser HTTPS — o plugin nativo de upload recusa qualquer outra coisa:

```bash
API_URL=https://seu-dominio/api/v1 ./infra/android/build-apk.sh
```

No Android a captura continua com o Waze em primeiro plano: `@capgo/background-geolocation` mantém um foreground service com notificação persistente, e o plugin nativo `NativeBackgroundUpload` enfileira cada ponto em `SharedPreferences` e envia por HTTPS sem depender da WebView, que o sistema congela quando o app sai da tela. Enquanto o envio é nativo, o JavaScript não enfileira nem envia ponto algum: dois remetentes para o mesmo `clientPointId` fazem a API rejeitar os dois lados como divergentes ou fora de ordem.

O app declara `ACCESS_COARSE_LOCATION` e `ACCESS_FINE_LOCATION`; o plugin acrescenta `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_LOCATION` e `POST_NOTIFICATIONS` na fusão do manifesto. `ACCESS_BACKGROUND_LOCATION` não é declarada de propósito: o foreground service é iniciado com o app visível, o que dispensa essa permissão e o processo de revisão que ela exige na Play Store.

A detecção de chegada e a finalização automática ainda rodam em JavaScript, então acontecem quando você volta ao app — não com o Waze ainda na frente. O trajeto não se perde nesse intervalo, porque os pontos já subiram pelo serviço nativo. Continuam pendentes: gerenciadores de bateria agressivos de alguns fabricantes, retomada após reinício do aparelho e testes em uma matriz real de aparelhos.

### Conferir a captura em segundo plano

A captura nativa não pode ser observada de dentro do aparelho sem trazê-lo de volta ao primeiro plano, que é exatamente a condição sob teste. O monitor consulta a API pelo lado de fora e mostra se pontos aceitos continuam chegando:

```bash
npm run watch:trip
```

Ele acompanha `GET /trips/active` a cada 15 s e imprime contagem de pontos, distância e a idade do último ponto. `API_URL` troca o servidor, `INTERVAL_MS` o intervalo e `STALL_MS` o silêncio que dispara o alerta:

```bash
API_URL=http://localhost:3000/api/v1 INTERVAL_MS=10000 npm run watch:trip
```

O roteiro que dá uma resposta confiável:

1. Rode o monitor em outra máquina, ou em um terminal que não seja o aparelho.
2. Inicie a viagem no app e deixe o Waze abrir.
3. **Bloqueie a tela e não volte ao app** até chegar.
4. Acompanhe as linhas: `✓ pontos subindo` com a tela bloqueada é a prova de que o serviço nativo está enviando. `✗ a captura parou de enviar` indica que o foreground service foi morto — em geral o gerenciador de bateria do fabricante.

`Ctrl+C` encerra e resume quantos pontos chegaram durante a observação.

## Deploy em VPS com HTTPS

O arquivo `docker-compose.production.yml` executa um stack isolado com PostGIS, migration one-shot, API, web e Caddy. Somente `443/tcp` e `443/udp` são publicados; API e banco permanecem na rede Docker. O proxy usa o desafio TLS-ALPN do HTTPS automático, permitindo coexistir com outro serviço já ligado à porta 80.

Crie `.env.production` fora do Git:

```dotenv
APP_DOMAIN=diario-estrada.example.com
POSTGRES_DB=trip_journal
POSTGRES_USER=trip_app
POSTGRES_PASSWORD=replace-with-a-generated-secret
API_RATE_LIMIT_MAX=60
API_RATE_LIMIT_WINDOW_MS=60000
```

Então execute:

```bash
docker compose --env-file .env.production -f docker-compose.production.yml config --quiet
docker compose --env-file .env.production -f docker-compose.production.yml build
docker compose --env-file .env.production -f docker-compose.production.yml up -d
docker compose --env-file .env.production -f docker-compose.production.yml ps
```

O DNS de `APP_DOMAIN` deve apontar para a VPS e a porta 443 deve estar liberada. Para o APK, compile com `VITE_API_URL=https://APP_DOMAIN/api/v1`. O endpoint temporário não substitui autenticação: antes de armazenar dados pessoais reais, implemente identidade/autorização por usuário.

## Limitações conhecidas

- Rastreamento web somente em primeiro plano; mantenha a tela ativa.
- Uma viagem em andamento pode ser cancelada, o que apaga a viagem e seus pontos; viagens já finalizadas não têm exclusão, e não há exclusão de conta, retenção automática nem publicação na Play Store.
- Sem navegação própria, geocodificação, POIs automáticos ou rota importada do Waze.
- A nota de IA sai do seu servidor para o provedor configurado, em agregados sem coordenada. Sem chave, nenhum dado deixa o servidor.
- O resumo factual é determinístico e continua sendo a fonte de verdade. Ao lado dele pode aparecer uma nota escrita por IA — opcional, identificada como gerada, e verificada.
- Build Android nativo requer JDK/SDK locais; o gate reproduzível do repositório cobre build web e `cap sync`.
