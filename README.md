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

Cada ponto leva um `clientPointId`. Reenvios idênticos são idempotentes; payload divergente ou ordem inválida produz conflito sem alterar a trilha. A finalização também é idempotente e recalcula/persiste métricas, paradas e resumo em transação.

## API

Base direta: `http://localhost:3000/api/v1`. Pelo frontend: `http://localhost:4310/api/v1`.

| Método | Rota                         | Resultado                                             |
| ------ | ---------------------------- | ----------------------------------------------------- |
| `POST` | `/trips`                     | cria viagem ativa com o primeiro ponto real           |
| `GET`  | `/trips/active`              | snapshot ativo ou `204`                               |
| `POST` | `/trips/:id/locations`       | ingere lote ordenado e idempotente, máximo 100 pontos |
| `POST` | `/trips/:id/finish`          | finaliza e retorna o detalhe persistido               |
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
- O usuário demo não é uma fronteira de segurança. Autenticação/autorização reais são obrigatórias antes de expor o serviço publicamente.
- Tiles OpenStreetMap e Waze são dependências externas. Falha de tiles não interrompe captura/métricas, e abrir o Waze não muda o estado da viagem.

## Android com Capacitor

O scaffold está em `apps/web/android`, usa `br.com.diariodeestrada.app` e copia o build Vite de `dist`. Para desenvolvimento nativo, instale Node 20/npm 10, JDK compatível, Android Studio e o Android SDK; depois:

```bash
npm ci
npm run cap:sync -w @trip/web
npm run cap:open -w @trip/web
```

Não instale o Capacitor globalmente. Em dispositivo/emulador, defina `VITE_API_URL` para um endpoint HTTPS alcançável antes do build; `localhost` no Android aponta para o próprio aparelho.

O Android atual declara apenas `ACCESS_COARSE_LOCATION` e `ACCESS_FINE_LOCATION`. A captura é em primeiro plano e não continua de forma confiável com tela bloqueada ou app em background.

Background real é uma etapa futura, não simulada neste MVP. Ela exige selecionar e auditar um provider/plugin nativo, implementar foreground service e notificação persistente, solicitar `ACCESS_BACKGROUND_LOCATION` com consentimento e disclosure claros, tratar reinício/bateria/fabricantes, manter a fila idempotente, realizar testes em aparelhos e revisar políticas de privacidade e da Play Store.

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
- Sem autenticação real, exclusão de conta/viagens, retenção automática ou publicação na Play Store.
- Sem navegação própria, geocodificação, POIs automáticos ou rota importada do Waze.
- Sem IA externa: o resumo é factual e determinístico.
- Build Android nativo requer JDK/SDK locais; o gate reproduzível do repositório cobre build web e `cap sync`.
