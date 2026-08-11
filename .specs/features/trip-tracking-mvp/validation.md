# MVP de Registro de Viagens — Validação da Correção de GPS

**Data**: 2026-08-11
**Spec**: `.specs/features/trip-tracking-mvp/spec.md`
**Diff**: `339026a..81ebc74`
**Verificador**: subagente independente (autor != verificador)
**Veredito**: **PASS**

## Escopo

Validação independente da correção de leitura inicial de GPS em `StartTripPage`: bloquear `accuracyM` inválida ou acima de 50 metros antes da API, orientar o usuário, distinguir rejeição `LOCATION_INVALID`, preservar a orientação de `LocationError` e manter `TypeError` como falha de conexão. Nenhuma implementação ou teste foi alterado pelo verificador; somente este relatório foi substituído.

## Critérios ancorados na especificação

| Critério                    | Resultado definido                                                             | Evidência `arquivo:linha` + asserção                                                                                                                                                                                   | Resultado |
| --------------------------- | ------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| Accuracy acima de 50 m      | Mostrar orientação de GPS impreciso e não chamar a API.                        | `apps/web/src/pages/StartTripPage.test.tsx:143-159` parametriza `accuracyM=500`, exige alerta contendo `O sinal GPS está impreciso` e `expect(startTrip).not.toHaveBeenCalled()`. Produção: `StartTripPage.tsx:55-63`. | PASS      |
| Accuracy inválida           | Valores zero e não finitos recebem a mesma orientação e não chegam à API.      | `StartTripPage.test.tsx:143-159` parametriza `0` e `Number.NaN` com as mesmas asserções exatas de mensagem e zero chamadas. Produção verifica `Number.isFinite` e `<= 0` em `StartTripPage.tsx:56-62`.                 | PASS      |
| Erro acionável              | A mensagem orienta área aberta/celular e aguardar alguns segundos.             | `StartTripPage.test.tsx:157-158` verifica o texto identificador; mensagem completa definida em `StartTripPage.tsx:22-23`.                                                                                              | PASS      |
| `ApiError LOCATION_INVALID` | Rejeição da localização inicial deve aparecer como GPS impreciso, não conexão. | `StartTripPage.test.tsx:161-172` injeta `new ApiError(400, 'LOCATION_INVALID', ...)` e exige alerta contendo `O sinal GPS está impreciso`. Branch em `StartTripPage.tsx:74-76`.                                        | PASS      |
| `LocationError TIMEOUT`     | Preservar a orientação específica emitida pelo provider de GPS.                | `StartTripPage.test.tsx:122-132` injeta `LocationError('TIMEOUT', 'O GPS demorou...')` e exige alerta contendo `O GPS demorou para responder`. Branch em `StartTripPage.tsx:72-73`.                                    | PASS      |
| `TypeError` de rede         | Continuar exibindo a mensagem acionável de conexão.                            | `StartTripPage.test.tsx:134-141` injeta `new TypeError('offline')` e exige exatamente `Não conseguimos criar a viagem. Confira sua conexão e tente novamente.`                                                         | PASS      |

**Resultado ancorado**: **6/6 comportamentos com resultado exato; 0 lacunas de precisão.**

## Gates proporcionais

| Gate                                     | Resultado                                                                          |
| ---------------------------------------- | ---------------------------------------------------------------------------------- |
| `StartTripPage.test.tsx` no commit final | PASS, 12/12.                                                                       |
| Suíte web completa                       | PASS, 63/63, 0 falhas e 0 skips.                                                   |
| Web TypeScript/ESLint                    | PASS.                                                                              |
| Build web Vite/TypeScript                | PASS.                                                                              |
| Formatação/check/build de workspace      | PASS na correção; a emenda final alterou apenas a expansão parametrizada do teste. |
| Auditoria de dependências                | PASS, 0 vulnerabilidades em 456 dependências.                                      |

**Contagem web anterior (`339026a`)**: 58 testes.

**Contagem web final (`81ebc74`)**: 63 testes.
**Delta**: +5; nenhum teste removido, pulado ou enfraquecido.

Compose/Playwright não foi repetido nesta correção proporcional: os cinco cenários existentes não injetam as falhas específicas de provider/API verificadas aqui, enquanto o fluxo normal de início permanece coberto pela suíte de componente completa e pelo build.

## Sensor de discriminação

As mutações foram feitas somente em worktree descartável e removidas depois. A árvore real não recebeu mutações.

| Mutação | Falha injetada                                                                               | Resultado do teste                                                                                                                                       | Resultado |
| ------- | -------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| M1      | Remover as guardas `!Number.isFinite(accuracyM)` e `accuracyM <= 0`.                         | Na primeira versão o mutante sobreviveu, motivando a correção. Em `81ebc74`, o teste parametrizado falhou para zero e NaN (2 falhas), matando o mutante. | KILLED    |
| M2      | Elevar o limite de rejeição de `> 50` para `> 5.000`.                                        | O caso `accuracyM=500` não encontrou o alerta e avançou para a viagem ativa; suíte alvo falhou.                                                          | KILLED    |
| M3      | Remover o tratamento genérico de `LocationError`, enviando `TIMEOUT` ao fallback de conexão. | A asserção esperava `O GPS demorou para responder`, mas recebeu a mensagem de conexão; suíte alvo falhou.                                                | KILLED    |
| M4      | Trocar as mensagens dos branches `ApiError LOCATION_INVALID` e fallback `TypeError`.         | As asserções de GPS impreciso e conexão falharam simultaneamente com os valores invertidos.                                                              | KILLED    |

**Sensor**: **4/4 mortos, 0 sobreviventes — PASS.**

## Qualidade

| Princípio              | Resultado                                                                                         |
| ---------------------- | ------------------------------------------------------------------------------------------------- |
| Mudança mínima         | PASS — validação local e classificação de erros foram adicionadas diretamente ao fluxo existente. |
| Mudança cirúrgica      | PASS — apenas `StartTripPage.tsx` e seu teste mudam no diff.                                      |
| Sem escopo extra       | PASS — nenhuma alteração em captura, persistência, API ou navegação.                              |
| Payload/conjunções     | PASS — cada teste afirma mensagem e, para accuracy inválida/alta, ausência da chamada à API.      |
| Integridade dos testes | PASS — assertions foram acrescentadas; nenhum teste foi removido, pulado ou enfraquecido.         |
| Padrões do projeto     | PASS — mantém `LocationError`, `ApiError`, Testing Library e Vitest existentes.                   |

## Rastreabilidade

| Requisito                      | Estado                                                                                    |
| ------------------------------ | ----------------------------------------------------------------------------------------- |
| TRIP-01 AC2                    | Verificado: falha da posição inicial mantém nenhuma viagem ativa e mostra erro acionável. |
| Limite `GPS_MAX_ACCURACY=50 m` | Verificado: leitura acima do limite é bloqueada antes da API.                             |
| Accuracy inválida              | Verificado para zero e valor não finito.                                                  |
| T18 start-trip errors          | Verificado para GPS impreciso, timeout, permissão e rede sem regressão do fluxo normal.   |

## Resumo

**Overall**: **READY — PASS**

- **Spec-anchored**: 6/6 resultados exatos.
- **Gate**: web 63/63; check/build/audit aprovados.
- **Sensor**: 4/4 mortos.
- **Lacunas**: nenhuma funcional ou de cobertura no escopo corrigido.

O diff `339026a..81ebc74` distingue corretamente leituras iniciais inválidas/imprecisas, rejeição da API, timeout do provider e falha de conexão. Nenhuma lesson foi registrada porque a versão final não contém mutante sobrevivente, AC descoberto, lacuna de precisão, falha de gate ou `SPEC_DEVIATION`.
