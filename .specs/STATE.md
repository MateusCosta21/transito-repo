# Project State

## Decisions

### AD-001

- **Decision**: usar monorepo npm com `apps/web`, `apps/api` e `packages/shared`.
- **Reason**: compartilhar contratos sem acoplar domínio, infraestrutura e UI.
- **Trade-off**: exige configuração de workspaces e builds coordenados.
- **Scope**: todo o repositório.
- **Date**: 2026-08-10
- **Status**: active

### AD-002

- **Decision**: acessar PostgreSQL/PostGIS por SQL explícito com `pg` e migrations SQL.
- **Reason**: manter consultas espaciais e transações transparentes, evitando abstrações de ORM no MVP.
- **Trade-off**: mapeamento manual de rows e mais SQL versionado.
- **Scope**: backend e migrations.
- **Date**: 2026-08-10
- **Status**: active

### AD-003

- **Decision**: manter regras de métricas/paradas puras e abstrair localização por `LocationProvider`.
- **Reason**: testar o domínio sem plataforma e permitir providers web, Capacitor foreground e Android background futuro.
- **Trade-off**: uma fronteira adicional entre UI e APIs de localização.
- **Scope**: domínio de viagens e frontend/mobile.
- **Date**: 2026-08-10
- **Status**: active

### AD-004

- **Decision**: usar as portas host `4310` para web, `3000` para API e `5432` para PostGIS, todas sobrescrevíveis por ambiente.
- **Reason**: estavam livres na inspeção de 2026-08-10, enquanto portas Vite/Angular alternativas já estavam ocupadas.
- **Trade-off**: disponibilidade deve ser revalidada quando o ambiente mudar.
- **Scope**: Docker Compose e documentação local.
- **Date**: 2026-08-10
- **Status**: active

### AD-005

- **Decision**: receber destino como nome de lugar/endereço e delegar sua resolução ao parâmetro textual `q` do Waze; coordenadas de destino são opcionais e apenas compatibilidade.
- **Reason**: motoristas não devem pesquisar nem digitar latitude/longitude, e o deep link oficial já aceita busca textual sem chave de API.
- **Trade-off**: o Waze navega para a primeira correspondência; endereços ambíguos devem incluir cidade/UF e não há autocomplete interno no MVP.
- **Scope**: contrato de destino, início de viagem, histórico e navegação externa.
- **Date**: 2026-08-10
- **Status**: active

### AD-006

- **Decision**: uma leitura inicial válida com accuracy acima de 50 m cria a viagem `ACTIVE`, ancora `start_location`/`started_at`, mas não entra em `trip_locations`, rota ou métricas; o watch descarta leituras imprecisas até receber a primeira leitura confiável.
- **Reason**: navegadores em computadores sem GPS dedicado fornecem localização aproximada e não devem bloquear a sessão, mas falsificar precisão ou calcular distância a partir dela corromperia o diário.
- **Trade-off**: a viagem pode permanecer ativa com distância zero até o aparelho obter sinal preciso; para métricas reais, ainda é necessário GPS adequado.
- **Scope**: contrato de início, criação PostgreSQL e telas inicial/ativa.
- **Date**: 2026-08-11
- **Status**: active

### AD-007

- **Decision**: implantar o MVP em um projeto Compose isolado, publicar somente Caddy em 443 e usar temporariamente `diario-estrada.187-77-247-211.sslip.io`; banco, API e web permanecem sem portas host.
- **Reason**: a VPS já executa o stack `petfind` na porta 80; TLS-ALPN em 443 permite validar o APK sem alterar esse serviço legado.
- **Trade-off**: o domínio baseado em IP é apenas staging e a API ainda não possui autenticação real para dados pessoais de produção.
- **Scope**: deploy VPS e endpoint consumido pelo APK.
- **Date**: 2026-08-11
- **Status**: active

## Handoff

- **Feature**: trip-tracking-mvp
- **Phase / Task**: Execute — T27 isolated HTTPS VPS deploy
- **Completed**: T1–T26 implementation, including address-first destination and non-blocking coarse initial GPS
- **In-progress** (file:line): production Compose/Caddy configuration and remote deployment
- **Next step**: validate production config, deploy to VPS and run public smoke checks
- **Blockers**: none
- **Uncommitted files**: T27 production configuration and metadata
- **Branch**: `main`
