# MVP de Registro de Viagens — Contexto

**Gathered:** 2026-08-10
**Spec:** `.specs/features/trip-tracking-mvp/spec.md`
**Status:** Approved

## Feature Boundary

Entrega uma fatia vertical utilizável: iniciar viagem, capturar GPS real em foreground web, persistir pontos em PostGIS, acompanhar percurso, detectar paradas, finalizar, gerar resumo determinístico, consultar histórico/detalhe e abrir destino no Waze. A fronteira nativa existe desde o início, mas a execução efetiva em background Android fica para a fase nativa.

## Environment Discovery

- O workspace não possui arquivos de aplicação.
- `.git` é um diretório vazio e somente leitura; `git status` informa que o workspace não é um repositório.
- Portas TCP observadas como ocupadas: `22`, `53`, `80`, `631`, `1337`, `4200`, `5173`, `5434`, `7700` e portas efêmeras locais.
- Portas propostas e verificadas como livres: frontend `4310`, API `3000`, PostgreSQL/PostGIS `5432`.
- A disponibilidade é um retrato de 2026-08-10; o Compose documentará como sobrescrever cada porta por variável de ambiente.

## Implementation Decisions

### Produto e interface

- Mobile-first, aparência de aplicativo de viagem, não de dashboard administrativo.
- Navegação inferior para Home, Viagens e Configurações; viagem ativa recebe prioridade visual e rota própria.
- Mapa sempre representa pontos persistidos/aceitos; nunca interpola uma rota rodoviária inexistente.
- Destino é informado como nome de lugar ou endereço; latitude/longitude não aparecem no formulário. O Waze resolve a busca textual ao abrir a navegação.
- Tema escuro preparado por tokens CSS e preferência persistida.

### Dados e confiabilidade

- Pontos GPS são linhas individuais, não um JSON agregado.
- O servidor recalcula métricas ao finalizar e é a fonte de verdade para o resumo.
- O cliente mantém uma fila de envio para falhas transitórias; IDs do cliente tornam retry idempotente.
- Logs normais evitam coordenadas completas por privacidade.

### Localização e Android

- `LocationProvider` define permissões, obtenção inicial, watch e stop.
- Uma leitura inicial aproximada não bloqueia a criação: ancora apenas local/horário da viagem e fica fora da trilha e das métricas; a tela ativa aguarda o primeiro ponto com accuracy de até 50 m.
- `WebLocationProvider` usa Geolocation API apenas em foreground.
- `CapacitorLocationProvider` usa API nativa quando disponível, mas não promete background por si só.
- O futuro background Android será um adaptador separado apoiado em foreground service, notificação persistente, permissões e persistência local; deverá ser validado em dispositivo real.

### Agent's Discretion

- Tipografia, paleta, microinterações e composição visual dentro do caráter moderno/mobile solicitado.
- Escolha da biblioteca de estado, desde que pequena e sem duplicar estado do servidor.
- Organização exata dos módulos, preservando Controller/Service/Repository/Domain.

### Declined / Undiscussed Gray Areas → Assumptions

- Autenticação completa, offline prolongado e retenção/exclusão foram registrados como defaults explícitos em `spec.md`, não inferidos silenciosamente. Geocodificação interna continua fora do escopo porque o Waze recebe a busca textual diretamente.

## Architecture Approaches for Approval

### A — Monorepo modular com SQL explícito (recomendada)

- npm workspaces: `apps/web`, `apps/api`, `packages/shared`.
- API Fastify + Zod + `pg`; migrations SQL versionadas; PostGIS `geography(Point,4326)` e índices GiST/B-tree.
- Domínio puro calcula métricas e paradas; repositório executa SQL; React consome REST.
- Vantagens: baixo peso, consultas espaciais transparentes, ótima testabilidade e poucas abstrações.
- Trade-off: mais SQL escrito e mapeamento manual de rows.

### B — Monorepo modular com ORM TypeORM

- Mesma divisão, usando TypeORM para entidades, migrations e repositórios.
- Vantagens: produtividade CRUD e suporte conhecido a colunas espaciais.
- Trade-off: mais decorators/magia, queries espaciais ainda exigem SQL e maior superfície de runtime.

### C — Backend framework completo com NestJS

- React/Vite + API NestJS em módulos Controller/Service/Repository.
- Vantagens: convenções fortes, injeção de dependência e estrutura familiar para times grandes.
- Trade-off: mais boilerplate e custo conceitual para um MVP que ainda possui poucos domínios.

**Approved:** abordagem A. Ela mantém SOLID sem overengineering, permite aproveitar PostGIS diretamente e deixa a fronteira de localização/IA bem explícita.

## Specific References

- Home: “Olá, Mateus”, “Para onde vamos hoje?”, CTA “Iniciar viagem” e última viagem.
- Tela ativa: duração, distância, movimento, parado, paradas, mapa e CTA “Finalizar viagem”.
- Resumo: origem → destino, métricas, mapa e timeline de início/parada/retomada/fim.
- Waze é navegador opcional; o aplicativo continua sendo a fonte do registro.

## Deferred Ideas

- Autenticação real e múltiplos usuários.
- Plugin/serviço de background Android e bateria otimizada.
- Reverse geocoding e identificação de restaurante, posto, ponto turístico, hotel e praia.
- Provedor de IA externo atrás de `TripSummaryGenerator`.
- Políticas de exportação, exclusão e retenção de dados pessoais.
