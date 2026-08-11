# MVP de Registro de Viagens — Especificação

## Problem Statement

Construir a fundação mobile-first de um aplicativo que registra uma viagem exclusivamente a partir de posições reais do GPS, persiste o trajeto e produz métricas, paradas, mapa, histórico e resumo final. A mesma aplicação React deve funcionar no navegador em primeiro plano e estar preparada para empacotamento Android com Capacitor e futura captura nativa em segundo plano.

## Goals

- [x] Registrar uma viagem ponta a ponta sem inventar pontos ou métricas.
- [x] Exibir viagem em andamento, mapa, resumo, timeline e histórico em uma interface mobile-first.
- [x] Separar captura de localização, regras de domínio, persistência e apresentação.
- [x] Executar frontend, API e PostGIS por Docker Compose com configuração segura e healthchecks.
- [x] Cobrir por testes as regras de distância, duração, movimento, parada e finalização.

## Out of Scope

| Feature                                                | Reason                                                                                            |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| Rastreamento real em background fora do Android        | O APK Android usa serviço foreground com notificação; outras plataformas continuam fora do escopo |
| Publicação e assinatura na Play Store                  | Etapa de distribuição posterior                                                                   |
| Provedor externo de IA                                 | O MVP usa `TripSummaryGenerator` determinístico no backend                                        |
| Identificação automática de POIs                       | Fase futura já prevista por interface/modelagem                                                   |
| Navegação própria ou ingestão de rota do Waze          | Waze é somente navegador via deep link                                                            |
| Recuperação de senha, OAuth e gestão completa de conta | Fora do núcleo de rastreamento do MVP                                                             |
| Geocodificação/reverse geocoding paga                  | Origem/destino usam rótulos fornecidos ou fallback por coordenadas                                |

## Assumptions & Open Questions

| Assumption / decision            | Chosen default                                                                                                          | Rationale                                                                                                  | Confirmed? |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ---------- |
| Identidade no MVP                | Um usuário de demonstração criado na migration; a tela de entrada seleciona essa identidade sem autenticação real       | Permite testar o fluxo completo sem fingir segurança; autenticação real fica explicitamente fora do escopo | sim        |
| Execução web                     | Rastreamento somente enquanto a página está ativa; nenhuma promessa de background no navegador                          | A plataforma web não garante captura contínua com tela bloqueada                                           |
| Conectividade intermitente       | Pontos pendentes permanecem em fila local e são reenviados em lotes ordenados                                           | Evita perda imediata de dados no fluxo mobile sem transformar o MVP em sistema offline completo            |
| Parada padrão                    | `STOP_MIN_DURATION=180000 ms`, `STOP_RADIUS_METERS=35`, `STOP_MAX_SPEED_MPS=1.5`                                        | Três minutos diferencia semáforos de paradas reais; todos os valores são configuráveis                     |
| Captura padrão                   | `GPS_INTERVAL=10000 ms`, `GPS_MIN_DISTANCE=10 m`, `GPS_MAX_ACCURACY=50 m`                                               | Equilibra bateria, densidade e ruído para um primeiro baseline testável                                    |
| Pontos anômalos                  | Rejeitar accuracy inválida/alta, timestamps regressivos e velocidade derivada acima de `GPS_MAX_PLAUSIBLE_SPEED_MPS=60` | Impede saltos de GPS de corromper métricas sem inventar correções                                          |
| Cálculo de distância             | Soma das distâncias geodésicas entre pontos válidos consecutivos, em ordem de timestamp                                 | Resultado auditável e derivado apenas do GPS                                                               |
| Tempo em movimento/parado        | Tempo parado é a soma de paradas detectadas; tempo em movimento é duração total menos tempo parado                      | Regra simples, determinística e coerente para o MVP                                                        |
| Velocidade média                 | Distância total dividida pelo tempo em movimento; zero quando não houver movimento                                      | Evita diluir a velocidade pelas paradas                                                                    |
| Velocidade máxima                | Maior velocidade GPS válida; quando ausente, maior velocidade derivada válida entre pontos                              | Usa dados reais e omite valores impossíveis                                                                |
| Ingestão duplicada               | Cada ponto leva `clientPointId` único por viagem; repetição retorna sucesso sem duplicar                                | Torna reenvios seguros                                                                                     |
| Concorrência                     | Uma única viagem ativa por usuário, protegida no banco; finalizar viagem é idempotente                                  | Evita estados conflitantes e tolera retry mobile                                                           |
| Retenção                         | Sem expiração automática no MVP                                                                                         | Exclusão/privacidade precisa de requisito de produto próprio                                               |
| Rate limiting                    | Limite conservador por IP nas rotas e limite explícito de pontos por lote                                               | Protege a API sem autenticação completa                                                                    |
| Mapa                             | Leaflet + tiles OpenStreetMap com atribuição; sem chave externa                                                         | Adequado ao MVP e desacoplado da captura GPS                                                               |
| Portas verificadas em 2026-08-10 | frontend `4310`, API `3000`, banco `5432`                                                                               | `5173`, `4200` e `5434` estavam ocupadas; as escolhidas estavam livres                                     | sim        |

**Open questions:** nenhuma — os defaults foram aprovados para iniciar a implementação.

## User Stories

### P1: Iniciar e registrar uma viagem real

**User Story**: Como viajante, quero iniciar uma viagem e registrar pontos reais do dispositivo para não depender de uma rota estimada.

**Acceptance Criteria**:

1. WHEN o usuário inicia sem viagem ativa e concede localização THEN o sistema SHALL criar uma viagem `ACTIVE`; se a leitura inicial tiver accuracy de até `GPS_MAX_ACCURACY`, ela SHALL ser o primeiro ponto aceito, mas uma leitura válida menos precisa SHALL apenas ancorar início/horário e o sistema SHALL aguardar o primeiro ponto preciso sem bloquear a viagem.
2. WHEN a permissão é negada ou a posição inicial falha THEN o sistema SHALL manter nenhuma viagem ativa e mostrar um erro acionável.
3. WHEN chegam pontos válidos durante uma viagem ativa THEN o sistema SHALL persistir registros individuais, ordenáveis por timestamp e idempotentes por `clientPointId`.
4. WHEN um ponto viola limites de coordenadas, accuracy ou ordenação THEN a API SHALL rejeitá-lo com erro de validação sem alterar métricas persistidas.
5. WHEN a rede falha após a captura THEN o cliente SHALL manter o ponto pendente e tentar reenvio em lote sem duplicação.

**Independent Test**: iniciar com localização simulada pelo navegador, enviar uma sequência conhecida e consultar a viagem contendo exatamente os pontos aceitos.

### P1: Acompanhar a viagem em andamento

**User Story**: Como viajante, quero acompanhar tempo, distância, movimento, paradas e o trajeto para saber o estado atual da viagem.

**Acceptance Criteria**:

1. WHEN a viagem está ativa THEN a tela SHALL destacar “Viagem em andamento”, cronômetro, distância, tempo em movimento, tempo parado, total de paradas, mapa e botão “Finalizar viagem”.
2. WHEN novos pontos válidos são aceitos THEN as métricas e a polilinha SHALL refletir apenas esses pontos reais.
3. WHEN não há suporte seguro a background na web THEN a tela SHALL informar a limitação sem simular captura.
4. WHEN o APK Android envia o Waze ao primeiro plano THEN o sistema SHALL manter a captura por serviço foreground visível e usar transporte HTTP nativo.

**Independent Test**: reproduzir uma trilha conhecida e observar números e polilinha atualizados.

### P1: Detectar paradas e calcular métricas

**User Story**: Como viajante, quero distinguir movimento, trânsito curto e paradas reais para receber um resumo confiável.

**Acceptance Criteria**:

1. WHEN pontos permanecem dentro de `STOP_RADIUS_METERS`, abaixo de `STOP_MAX_SPEED_MPS`, por pelo menos `STOP_MIN_DURATION` THEN o sistema SHALL gerar uma parada com início, fim, duração e centro geográfico.
2. WHEN a imobilidade dura menos de `STOP_MIN_DURATION` THEN o sistema SHALL não contabilizá-la como parada.
3. WHEN a viagem possui pontos válidos THEN o sistema SHALL calcular distância pela soma geodésica dos segmentos, duração total por timestamps, tempo parado pela soma das paradas, tempo em movimento pela diferença, média por distância/tempo em movimento e máxima por velocidade válida.
4. WHEN pontos contêm salto impossível ou baixa precisão conforme configuração THEN o sistema SHALL excluí-los do cálculo e registrar o motivo de rejeição em log estruturado.
5. WHEN leituras estacionárias oscilam dentro da incerteza combinada do GPS THEN o sistema SHALL manter distância, velocidade média e velocidade máxima em zero, mesmo que o sensor reporte velocidade baixa.

**Independent Test**: executar fixtures com deslocamento, parada curta, parada longa e outlier e comparar cada métrica com o valor esperado da fixture.

### P1: Finalizar e resumir a viagem

**User Story**: Como viajante, quero finalizar uma viagem e receber um resumo auditável para recordar o percurso.

**Acceptance Criteria**:

1. WHEN o usuário finaliza uma viagem ativa THEN o sistema SHALL registrar fim/local final, recalcular todas as métricas no backend, persistir paradas, mudar o estado para `FINISHED` e produzir resumo determinístico somente com campos disponíveis.
2. WHEN a finalização é repetida THEN o sistema SHALL retornar o mesmo resultado final sem duplicar paradas ou resumo.
3. WHEN a viagem não possui pontos suficientes para um segmento THEN distância e velocidades SHALL ser zero e o resumo SHALL omitir afirmações indisponíveis.
4. WHEN o detalhe é exibido THEN a tela SHALL mostrar início, fim, duração, movimento, parada, distância, velocidades, número de paradas, mapa com início/trajeto/paradas/fim e timeline cronológica.
5. WHEN o APK recebe um ponto com accuracy de até 30 m, velocidade de até 2 m/s e distância de até 60 m do destino resolvido THEN o sistema SHALL persistir o ponto e finalizar automaticamente; a ação manual SHALL permanecer disponível.

**Independent Test**: finalizar uma fixture e comparar resposta, banco, resumo, mapa e timeline.

### P1: Consultar histórico

**User Story**: Como viajante, quero consultar minhas viagens finalizadas e reabrir seus detalhes.

**Acceptance Criteria**:

1. WHEN o usuário abre “Minhas viagens” THEN o sistema SHALL listar cards em ordem decrescente com origem, destino, data, distância, duração e paradas.
2. WHEN não existem viagens THEN o sistema SHALL mostrar estado vazio com ação para iniciar uma viagem.
3. WHEN um card é selecionado THEN o sistema SHALL abrir o mesmo detalhe persistido da viagem.

**Independent Test**: criar duas viagens, verificar ordem e abrir cada detalhe.

### P1: Abrir destino no Waze sem delegar rastreamento

**User Story**: Como viajante, quero abrir meu destino no Waze enquanto o aplicativo mantém sua própria viagem.

**Acceptance Criteria**:

1. WHEN o usuário informa nome de lugar ou endereço THEN o sistema SHALL persistir esse rótulo sem exigir latitude/longitude manual e “Abrir no Waze” SHALL abrir `https://waze.com/ul` com `q`, `navigate=yes` e `utm_source`, usando valores URL-encoded.
2. WHEN o Waze é aberto THEN a viagem SHALL permanecer `ACTIVE` e nenhuma métrica SHALL depender do Waze.
3. WHEN um destino legado possui somente coordenadas THEN o deep link SHALL continuar usando `ll` como fallback compatível.
4. WHEN o APK entrega a navegação ao Waze THEN destino e viagem `ACTIVE` SHALL estar persistidos e o watch foreground SHALL estar iniciado, evitando perder a preparação se o Android suspender o WebView.
5. WHEN o Android 13+ ainda não concedeu notificações THEN o APK SHALL solicitar essa permissão antes de iniciar e não SHALL prometer captura invisível se ela for negada.

**Independent Test**: verificar a URL produzida e consultar que a viagem continua ativa.

### P1: Executar a fundação via Docker e Capacitor

**User Story**: Como equipe de desenvolvimento, queremos um ambiente reproduzível e uma fronteira nativa clara para evoluir até Android.

**Acceptance Criteria**:

1. WHEN `docker compose up --build` é executado com `.env` válido THEN PostGIS, API e frontend SHALL iniciar com healthchecks e dependências condicionadas à saúde.
2. WHEN as imagens são inspecionadas THEN processos de aplicação SHALL executar como usuário não-root e segredos SHALL vir apenas de variáveis de ambiente.
3. WHEN o frontend é compilado THEN Capacitor SHALL usar o build Vite como `webDir` e oferecer contratos `LocationProvider`, `WebLocationProvider` e `CapacitorLocationProvider` selecionados por plataforma.
4. WHEN executado no navegador THEN apenas `WebLocationProvider` SHALL capturar localização em foreground.
5. WHEN o projeto é lido THEN README SHALL documentar portas, setup, migrations, testes, limitações web e plano concreto de background Android.

**Independent Test**: subir Compose, consultar health endpoints, abrir a aplicação e executar build/sync do Capacitor sem instalar dependências globais.

### P2: Configurações e tema

**User Story**: Como usuário, quero visualizar preferências de rastreamento e usar tema escuro para adaptar a experiência.

**Acceptance Criteria**:

1. WHEN o usuário alterna o tema THEN a aplicação SHALL persistir preferência claro/escuro no dispositivo.
2. WHEN abre Configurações THEN a aplicação SHALL explicar intervalos de GPS, privacidade e suporte de background sem expor segredos.

**Independent Test**: alternar tema, recarregar e verificar persistência.

## Edge Cases

- WHEN timestamps chegam fora de ordem ou repetidos com payload divergente THEN a API SHALL responder `409` e não alterar a trilha.
- WHEN não existe viagem ativa para receber ponto/finalização THEN a API SHALL responder `409` com código de erro estável.
- WHEN duas tentativas de início concorrem THEN somente uma viagem SHALL permanecer ativa.
- WHEN latitude/longitude estão fora de `[-90,90]`/`[-180,180]` THEN a API SHALL responder `400`.
- WHEN o lote excede o limite configurado THEN a API SHALL responder `413`.
- WHEN PostGIS está indisponível THEN a API SHALL falhar healthcheck e não afirmar que persistiu dados.
- WHEN tiles do mapa falham THEN detalhes e métricas SHALL continuar utilizáveis com mensagem de indisponibilidade do mapa.
- WHEN não há velocidade ou altitude THEN o sistema SHALL armazenar `null` e o resumo SHALL não inventar valores.
- WHEN a primeira leitura possui coordenadas/timestamp válidos mas accuracy acima do limite de métricas THEN a viagem SHALL iniciar com zero pontos aceitos; leituras imprecisas do watch SHALL ser descartadas localmente até chegar um ponto preciso.

## Implicit-Requirement Dimensions

| Dimension                                | Resolution                                                                                                         |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Input validation & bounds                | Coordenadas, timestamps, accuracy, tamanho de lote e IDs validados por schema no backend                           |
| Failure / partial-failure states         | Início aceita sinal aproximado sem inseri-lo na trilha; fila local trata falha posterior; finalização transacional |
| Idempotency / retry / duplicate handling | `clientPointId` único e finish idempotente                                                                         |
| Auth boundaries & rate limits            | Usuário demo fixo no MVP; rate limit por IP; autenticação real explicitamente fora do escopo                       |
| Concurrency / ordering                   | Índice parcial garante uma viagem ativa; timestamps monotônicos e locks/transação na finalização                   |
| Data lifecycle / expiry                  | Sem expiração automática; exclusão fica para requisito futuro                                                      |
| Observability                            | Logs JSON com request id, trip id, evento e razão de rejeição, sem coordenadas completas no log normal             |
| External-dependency failure              | Waze e tiles não bloqueiam captura; resumo local não depende de API externa                                        |
| State-transition integrity               | `ACTIVE -> FINISHED`; demais transições rejeitadas; finish repetido é idempotente                                  |

## Requirement Traceability

| Requirement ID | Story                                       | Status                      |
| -------------- | ------------------------------------------- | --------------------------- |
| TRIP-01        | Iniciar e registrar viagem                  | Complete (T19, T26)         |
| TRIP-02        | Validar e tornar ingestão idempotente       | Complete (T13, T24)         |
| TRIP-03        | Fila de sincronização local                 | Complete (T19)              |
| TRIP-04        | Tela de viagem ativa e mapa                 | Complete (T19)              |
| TRIP-05        | Detectar paradas                            | Complete (T14)              |
| TRIP-06        | Calcular métricas                           | Complete (T14)              |
| TRIP-07        | Finalizar de forma transacional/idempotente | Complete (T14)              |
| TRIP-08        | Gerar resumo determinístico                 | Complete (T14)              |
| TRIP-09        | Exibir detalhe e timeline                   | Complete (T21)              |
| TRIP-10        | Histórico                                   | Complete (T20)              |
| TRIP-11        | Deep link do Waze                           | Complete (T22)              |
| TRIP-12        | Docker/PostGIS/healthchecks                 | Complete (T4, T5, T24, T25) |
| TRIP-13        | Abstração web/Capacitor/background          | Complete (T7, T23, T25)     |
| TRIP-14        | Validação, erros e logs                     | Complete (T2, T5, T13, T25) |
| TRIP-15        | Configurações e tema                        | Complete (T22)              |

**Coverage:** 15 requisitos implementados e cobertos pelas tarefas T1–T25; 0 pendentes.

## Success Criteria

- [x] Um fluxo real start → pontos → finish → histórico é demonstrável em viewport mobile.
- [x] As métricas das fixtures são determinísticas e todos os testes críticos passam.
- [x] Reenvios não duplicam pontos, paradas ou resumo.
- [x] Nenhuma rota, métrica ou texto é inventado por IA.
- [x] Todo o ambiente de desenvolvimento sobe via Docker nas portas documentadas.
