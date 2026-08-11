# MVP de Registro de Viagens — Design

**Spec**: `.specs/features/trip-tracking-mvp/spec.md`
**Status**: Approved

## Architecture Overview

Abordagem A aprovada: monorepo npm com frontend React/Vite, API Fastify, contratos compartilhados e PostgreSQL/PostGIS acessado por SQL explícito. As regras de viagem permanecem puras e independentes de HTTP, banco, navegador e Capacitor.

```mermaid
flowchart LR
  U[Usuário] --> W[React mobile-first]
  W --> LP[LocationProvider]
  LP --> WEB[Web Geolocation]
  LP --> CAP[Capacitor Geolocation]
  W --> Q[Fila local de pontos]
  Q --> API[REST /api/v1]
  API --> C[Controllers + Zod]
  C --> S[Trip Service]
  S --> D[Domínio de métricas/paradas]
  S --> R[Trip Repository]
  R --> PG[(PostgreSQL + PostGIS)]
  S --> SG[TripSummaryGenerator local]
  W -. abre navegador .-> WAZE[Waze Deep Link]
```

## 1. Architecture Analysis

### Boundaries

- `apps/web`: apresentação, captura pelo provider selecionado, fila local e cache de consultas.
- `apps/api`: HTTP, validação, aplicação, domínio, repositórios e infraestrutura.
- `packages/shared`: DTOs, enums e schemas Zod transportáveis; nenhuma regra de banco ou UI.
- `infra/database/migrations`: SQL versionado e reversível quando possível.

### Backend dependency direction

```text
routes/controllers -> application services -> domain
                              |
                              v
                     repository interfaces
                              ^
                              |
                  postgres implementations
```

Controllers conhecem HTTP; services orquestram transações; domínio recebe estruturas imutáveis e devolve resultados; repositórios traduzem rows SQL. O frontend nunca acessa banco ou gerador de resumo diretamente.

### API surface

| Method | Path                          | Result                               |
| ------ | ----------------------------- | ------------------------------------ |
| `GET`  | `/health/live`                | processo disponível                  |
| `GET`  | `/health/ready`               | API e banco/PostGIS disponíveis      |
| `POST` | `/api/v1/trips`               | inicia viagem com primeiro ponto     |
| `GET`  | `/api/v1/trips`               | histórico paginado                   |
| `GET`  | `/api/v1/trips/active`        | viagem ativa ou `204`                |
| `GET`  | `/api/v1/trips/:id`           | detalhe com pontos, paradas e resumo |
| `POST` | `/api/v1/trips/:id/locations` | ingere lote idempotente              |
| `POST` | `/api/v1/trips/:id/finish`    | finaliza de forma idempotente        |

Respostas de erro usam `{ error: { code, message, requestId, details? } }`. O `requestId` aparece nos logs estruturados; coordenadas completas não aparecem nos logs de rotina.

## 2. Folder Structure

```text
.
├── apps/
│   ├── api/
│   │   ├── src/
│   │   │   ├── application/trips/
│   │   │   ├── config/
│   │   │   ├── domain/trips/
│   │   │   ├── infrastructure/database/
│   │   │   ├── infrastructure/repositories/
│   │   │   ├── presentation/http/
│   │   │   └── server.ts
│   │   └── test/{unit,integration,e2e}/
│   └── web/
│       ├── src/
│       │   ├── app/
│       │   ├── components/
│       │   ├── features/trips/
│       │   ├── infrastructure/api/
│       │   ├── infrastructure/location/
│       │   ├── pages/
│       │   └── styles/
│       └── test/
├── packages/shared/src/
├── infra/database/migrations/
├── tests/browser/
├── docker-compose.yml
└── README.md
```

Aliases: `@/` dentro de cada app e `@trip/shared` para contratos compartilhados. TypeScript usa `strict`, `noUncheckedIndexedAccess` e `exactOptionalPropertyTypes`.

## 3. Database Model

PostGIS é justificado por volume de pontos, índices espaciais e cálculos geodésicos em metros. O tipo escolhido é `geography(Point,4326)`; a documentação do PostGIS informa que operações de distância sobre geography usam unidades métricas e cobrem a Terra sem exigir projeção local.

### `users`

| Column         | Type         | Notes               |
| -------------- | ------------ | ------------------- |
| `id`           | uuid PK      | `gen_random_uuid()` |
| `display_name` | varchar(100) | usuário demo no MVP |
| `created_at`   | timestamptz  | auditável           |

### `trips`

| Column                              | Type                            | Notes                         |
| ----------------------------------- | ------------------------------- | ----------------------------- |
| `id`                                | uuid PK                         | —                             |
| `user_id`                           | uuid FK                         | índice por histórico          |
| `status`                            | enum/text check                 | `ACTIVE`, `FINISHED`          |
| `origin_label`, `destination_label` | varchar(160), nullable          | texto informado/fallback      |
| `destination`                       | geography(Point,4326), nullable | coordenadas opcionais/legadas |
| `started_at`, `finished_at`         | timestamptz                     | UTC                           |
| `start_location`, `end_location`    | geography(Point,4326)           | end nullable durante viagem   |
| métricas                            | bigint/integer/numeric          | metros, milissegundos, m/s    |
| `created_at`, `updated_at`          | timestamptz                     | auditoria                     |

Um índice parcial único em `(user_id) WHERE status = 'ACTIVE'` garante uma viagem ativa por usuário. Histórico usa `(user_id, started_at DESC)`.

O fluxo principal recebe `destination_label` como nome de lugar ou endereço e usa o parâmetro textual `q` do Waze. `destination` permanece opcional para compatibilidade com registros que já possuam coordenadas; o usuário nunca precisa digitá-las.

`start_location` pode registrar a leitura aproximada usada para iniciar a sessão, mas `trip_locations` recebe essa leitura somente quando `accuracy_m <= 50`. Assim, computadores sem GPS dedicado conseguem criar a viagem sem introduzir um ponto falso na polilinha ou nas métricas; o watch descarta novas leituras imprecisas localmente até obter sinal aceitável.

### `trip_locations`

| Column                                  | Type                  | Notes                            |
| --------------------------------------- | --------------------- | -------------------------------- |
| `id`                                    | bigint identity PK    | inserção eficiente               |
| `trip_id`                               | uuid FK               | delete cascade futuro controlado |
| `client_point_id`                       | uuid                  | idempotência                     |
| `recorded_at`                           | timestamptz           | ordem temporal                   |
| `position`                              | geography(Point,4326) | ponto real                       |
| `speed_mps`, `accuracy_m`, `altitude_m` | real nullable         | unidades explícitas              |

Índices únicos `(trip_id, client_point_id)` e `(trip_id, recorded_at, id)`, além de GiST em `position`. Nenhum trajeto é salvo como JSON; uma linha/LineString pode ser materializada no futuro sem substituir pontos brutos.

### `trip_stops`

| Column                   | Type                  | Notes                |
| ------------------------ | --------------------- | -------------------- |
| `id`                     | uuid PK               | —                    |
| `trip_id`                | uuid FK               | unique com sequência |
| `sequence`               | integer               | timeline             |
| `started_at`, `ended_at` | timestamptz           | limites inclusivos   |
| `duration_ms`            | bigint                | derivado             |
| `position`               | geography(Point,4326) | centro do cluster    |

### `trip_summaries`

| Column       | Type        | Notes                               |
| ------------ | ----------- | ----------------------------------- |
| `trip_id`    | uuid PK/FK  | exatamente um por viagem finalizada |
| `generator`  | varchar(40) | `deterministic-v1`                  |
| `content`    | text        | somente fatos calculados            |
| `created_at` | timestamptz | —                                   |

Todas as métricas usam unidades canônicas no banco/API; formatação localizada ocorre no frontend.

## 4. GPS Tracking Flow

```mermaid
sequenceDiagram
  participant UI as React
  participant LP as LocationProvider
  participant Q as LocalPointQueue
  participant API as Trip API
  participant DB as PostGIS
  UI->>LP: requestPermission + getCurrentPosition
  LP-->>UI: ponto inicial real
  UI->>API: POST /trips (ponto inicial + destino)
  API->>DB: transação create trip + point
  API-->>UI: viagem ACTIVE
  UI->>LP: watch(options)
  loop localização disponível
    LP-->>Q: point(clientPointId)
    Q->>API: lote ordenado
    API->>DB: validar + insert ON CONFLICT
    API-->>Q: IDs aceitos/rejeitados + snapshot
  end
  UI->>API: POST /finish
  API->>DB: lock trip + read points
  API->>API: métricas + paradas + resumo
  API->>DB: transação stops + summary + FINISHED
  API-->>UI: detalhe final
  UI->>LP: stop watch
```

`LocationProvider`:

```ts
interface LocationProvider {
  requestPermission(): Promise<LocationPermission>;
  getCurrentPosition(options: TrackingOptions): Promise<LocationSample>;
  watch(
    options: TrackingOptions,
    onSample: (sample: LocationSample) => void,
    onError: (error: LocationError) => void,
  ): Promise<LocationWatch>;
}

interface LocationWatch {
  stop(): Promise<void>;
}
```

Seleção ocorre por `Capacitor.isNativePlatform()`. A implementação web usa `navigator.geolocation.watchPosition` e para ao desmontar/finalizar. A implementação Capacitor usa o plugin oficial de geolocalização no foreground. Background futuro não reutiliza falsamente esse watch: implementará `BackgroundLocationProvider` com armazenamento nativo, foreground service e sincronização após retomada.

## 5. Stop Detection and Metrics

### Filtering

1. Ordenar por `recordedAt`, desempatar por ID de banco.
2. Validar limites, accuracy positiva e `<= GPS_MAX_ACCURACY`.
3. Ignorar duplicata exata; rejeitar timestamp regressivo no endpoint.
4. Calcular velocidade do segmento; marcar como outlier quando exceder `GPS_MAX_PLAUSIBLE_SPEED_MPS`.

### Distance

Somar a distância geodésica entre pontos válidos consecutivos. Para manter testes de domínio rápidos, o domínio usa Haversine com raio terrestre configurado; testes de integração confrontam o resultado com PostGIS dentro de tolerância explícita. PostGIS continua responsável por consultas espaciais e auditoria das coordenadas.

### Stop detector v1

1. Abrir candidato no primeiro ponto cuja velocidade observada/derivada seja `<= STOP_MAX_SPEED_MPS`.
2. Enquanto cada novo ponto permanecer a `<= STOP_RADIUS_METERS` do centro incremental, incorporá-lo ao candidato.
3. Se a janela alcançar `STOP_MIN_DURATION`, materializar uma parada do primeiro ao último ponto da janela.
4. Um ponto fora do raio ou acima do limite encerra o candidato/parada; duração abaixo do mínimo é descartada.
5. O centro é a média esférica simplificada de latitude/longitude, adequada ao pequeno raio configurado.

Essa estratégia rejeita semáforos de 40 segundos pelo limite temporal. O detector é uma interface (`StopDetector`) para permitir regras futuras com map matching/POIs sem alterar `FinishTripService`.

### Metrics

- `totalDurationMs = finishedAt - startedAt`.
- `stoppedDurationMs = sum(stop.durationMs)`, limitado à duração total.
- `movingDurationMs = totalDurationMs - stoppedDurationMs`.
- `averageSpeedMps = distanceMeters / (movingDurationMs / 1000)`, ou zero.
- `maximumSpeedMps = max(sample.speed válida, velocidade derivada válida)`, ou zero.
- `stopCount = stops.length`.

## 6. React and Capacitor Integration

- React Router oferece rotas `/`, `/start`, `/active`, `/trips`, `/trips/:id`, `/settings`.
- TanStack Query mantém estado remoto; estado efêmero de tracking fica em um `TripTrackingProvider` pequeno.
- IndexedDB, via wrapper mínimo, mantém a fila de pontos e tema; dados finais continuam no servidor.
- Leaflet renderiza pontos aceitos como polyline e markers de início/paradas/fim, com atribuição OSM.
- Capacitor aponta `webDir` para `apps/web/dist`; Android é adicionado por CLI e mantido versionado.
- Configuração de API usa variável build-time para web e URL alcançável pelo emulador/dispositivo em perfil Android.

### Visual direction

“Road journal” editorial e solar: fundo areia quente, tinta asfalto, laranja de sinalização raro e verde de confirmação. `Fraunces` destaca títulos e `Instrument Sans` sustenta UI/métricas com algarismos tabulares. Uma linha cartográfica/tracejado atravessa a home e reaparece na timeline; mapas ocupam áreas amplas em vez de cards aninhados. Touch targets têm no mínimo 44px, foco visível, safe areas e movimento reduzido.

## 7. Docker Strategy

```mermaid
flowchart TD
  DB[postgis/postgis :5432 healthcheck pg_isready] --> API[api :3000 healthcheck /health/ready]
  API --> WEB[web :4310 healthcheck HTTP]
```

- Compose possui `db`, `api` e `web`; somente PostGIS usa volume nomeado persistente.
- Banco publica `5432:5432`; API `3000:3000`; frontend `4310:8080` em Nginx não-root ou servidor estático equivalente.
- Dockerfiles multi-stage: dependências/build e runtime mínimo.
- API roda como usuário `node`; web runtime roda como usuário não-root.
- Healthchecks condicionam startup e `restart: unless-stopped` é evitado no perfil de desenvolvimento para falhas visíveis.
- `.env.example` contém apenas defaults não secretos/placeholders. Compose exige senha real e não inclui credencial no código.
- Migrations rodam como comando explícito/serviço one-shot antes da API; não são disparadas silenciosamente por cada réplica.
- `.dockerignore` exclui Git, builds, módulos, env e artefatos de teste.

## 8. Error Handling, Security and Observability

| Scenario                 | Handling                       | User impact                                                 |
| ------------------------ | ------------------------------ | ----------------------------------------------------------- |
| GPS negado/indisponível  | erro tipado do provider        | instrução para liberar localização; viagem não inicia       |
| ponto inválido           | `400 LOCATION_INVALID`         | ponto permanece com status rejeitado, sem corromper métrica |
| conflito de ordem/viagem | `409 TRIP_STATE_CONFLICT`      | cliente atualiza estado e interrompe watch se finalizada    |
| lote grande              | `413 LOCATION_BATCH_TOO_LARGE` | cliente divide/reduz lote                                   |
| banco indisponível       | `503 DEPENDENCY_UNAVAILABLE`   | fila local preservada e retry posterior                     |
| Waze/tiles indisponíveis | falha isolada                  | tracking e detalhes continuam disponíveis                   |

- Zod valida toda entrada e variáveis de ambiente.
- CORS usa origem configurada, `helmet` envia headers defensivos e rate limit cobre rotas de escrita.
- SQL parametrizado; nenhuma interpolação de coordenadas/IDs.
- Pino emite JSON com redaction de headers e contexto mínimo.
- A ausência de autenticação real é explícita; não haverá login fictício que pareça seguro.

## 9. Production VPS Topology

O deploy de VPS usa um projeto Compose separado: PostGIS sem porta publicada, migration one-shot, API e web apenas na rede interna e Caddy como única entrada em `443/tcp` e `443/udp`. O frontend continua encaminhando `/api/` para a API, então navegador e APK usam o mesmo endpoint HTTPS. O proxy não publica a porta 80, permitindo coexistência com o stack legado já presente na VPS; o certificado automático usa o desafio TLS-ALPN na porta 443.

O domínio temporário baseado no IP serve somente para validação do APK. A ausência de autenticação real permanece bloqueio explícito para uso público com dados pessoais.

## Code Reuse Analysis

Não há código existente para reutilizar; o workspace começou vazio. Reutilização será interna: schemas compartilhados alimentam frontend/API, fixtures alimentam testes de métricas e componentes visuais compartilham tokens/primitivos.

## Components

| Component                    | Location                                   | Purpose / interface                              |
| ---------------------------- | ------------------------------------------ | ------------------------------------------------ |
| `TripMetricsCalculator`      | `apps/api/src/domain/trips`                | calcula métricas de pontos válidos               |
| `RadiusDurationStopDetector` | `apps/api/src/domain/trips`                | implementa `StopDetector.detect(points, config)` |
| `TripSummaryGenerator`       | `apps/api/src/application/trips`           | gera texto somente dos fatos disponíveis         |
| `TripRepository`             | `apps/api/src/application/trips`           | contrato transacional de viagens/pontos/paradas  |
| `PostgresTripRepository`     | `apps/api/src/infrastructure/repositories` | SQL/PostGIS parametrizado                        |
| `LocationProvider`           | `apps/web/src/infrastructure/location`     | captura desacoplada da plataforma                |
| `LocalPointQueue`            | `apps/web/src/features/trips`              | retry idempotente e ordenado                     |
| `TripMap`                    | `apps/web/src/components`                  | polyline + markers a partir de pontos reais      |

## Risks & Concerns

| Concern                                              | Location         | Impact                                         | Mitigation                                                                                  |
| ---------------------------------------------------- | ---------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Workspace vazio                                      | raiz             | nenhuma convenção/teste prévio para reutilizar | padrões fortes, monorepo mínimo e matriz de testes derivada da spec                         |
| Background Android não é garantido pelo watch padrão | camada location  | perda de pontos com tela bloqueada             | contrato separado, documentação e fase nativa com foreground service/teste real             |
| GPS ruidoso pode inflar distância                    | domínio          | métricas incorretas                            | accuracy/outlier filters configuráveis e fixtures adversariais                              |
| Muitos pontos                                        | `trip_locations` | histórico pesado e consultas lentas            | linhas normalizadas, índices, paginação e detalhe controlado; simplificação futura separada |
| Ausência de auth no MVP                              | API              | sem isolamento real de usuários                | bind interno ao usuário demo, aviso explícito e sem exposição pública recomendada           |
| Tiles externos                                       | mapa             | indisponibilidade visual/termos                | atribuição OSM e fallback textual; nunca bloqueia tracking                                  |

## Research Notes

- Capacitor pode ser adicionado a uma aplicação web e fornece APIs nativas por plugins: https://capacitorjs.com/docs
- Waze recomenda `https://waze.com/ul`, aceita localização/destino e recomenda `utm_source`: https://developers.google.com/waze/deeplinks
- PostGIS oferece cálculos de distância para geometry/geography: https://postgis.net/docs/reference.html
- Fastify suporta TypeScript e validação por schemas/type providers: https://fastify.dev/docs/latest/Reference/TypeScript/

## Tech Decisions

| Decision        | Choice                                  | Rationale                                         |
| --------------- | --------------------------------------- | ------------------------------------------------- |
| Runtime/backend | Node.js + Fastify                       | pequeno, rápido e sem estrutura excessiva         |
| Persistence     | `pg` + SQL migrations                   | transparência para PostGIS e transações           |
| Spatial storage | `geography(Point,4326)`                 | distâncias globais em metros e índice espacial    |
| Validation      | Zod shared schemas                      | runtime validation + tipos derivados              |
| Domain tests    | Vitest                                  | TypeScript rápido e compartilhável no monorepo    |
| API integration | Vitest + PostGIS de teste via Compose   | valida SQL real sem mocks do banco                |
| Browser E2E     | Playwright                              | fluxo mobile e geolocation mocking reproduzível   |
| UI              | React Router + TanStack Query + Leaflet | fronteiras claras para navegação, servidor e mapa |
