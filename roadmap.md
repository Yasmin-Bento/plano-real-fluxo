# Roadmap — Fase 3

## Correção — assinaturas e faturas
- [x] Unificar previsões de assinaturas no cartão por fatura e vencimento, sem alterar registos
- [x] Distinguir pagamentos diretos e por cartão no Planeamento
- [x] Validar cálculos e ligações com dados fictícios isolados

- [x] Modelo de dados aditivo (cartões, compras, pagamentos de faturas, definições)
- [x] Moeda principal (lista ISO 4217 pesquisável; sem conversão)
- [x] Cartões de Crédito: cartões, compras, prestações, faturas, pagamentos parciais/totais, Dashboard, Planeamento, backup e integridade
- [x] Assinaturas: previsões estáveis, confirmação explícita, débito/débito direto/cartão, "quem suporta o custo" (eu / outra pessoa / reembolso → A Receber), equivalentes mensal/anual
- [x] Taxas de câmbio: referência em cache (12h, open.er-api.com, falha silenciosa) + taxa manual por assinatura; valor real pago tem prioridade; nenhum registo reescrito
- [x] Metas e jarros virtuais: 1 jarro por meta, reservar/levantar sem mexer em saldos, progresso, edição de objetivo sem alterar o jarro
- [x] Recomendações de poupança: livre − obrigações até à próxima receita − almofada; distribuição por prioridade/prazo; sem transferências automáticas
- [x] Cartões em Movimentações e Relatórios: compras (consumo) e pagamentos de fatura (liquidação) com filtros, CSV e PDF, sem dupla contagem
- [x] Backup v3 + integridade alargados (assinaturas, ocorrências duplicadas, metas, jarros negativos)
- [ ] Relatórios: secção dedicada de assinaturas e metas (atualmente via Movimentações/Cartões)
- [ ] Cloud/autenticação/espaços partilhados — fase futura, não ativar

# Roadmap — Fase 4
- [ ] Realizar receitas e despesas planeadas com valor/data reais, histórico e ligações estáveis
- [ ] Validar duplicação, edição, anulação e integração com dados isolados
- [x] Integrar resumo mensal realizado/pendente e disponibilidade com os cálculos partilhados
- [x] Validar reconciliação, continuidade e preservação com dados isolados
- [x] Menu lateral (expandir/recolher, gaveta no telemóvel)
- [x] Dashboard visual (dinheiro agora, livre para gastar + cálculo, próximos pagamentos, previsões, metas, balanço real, donut por categoria com filtros)
- [x] Saldo trazido do mês anterior derivado automaticamente; correções históricas propagam
- [x] Integridade: continuidade mensal, saldo consolidado, faturas duplicadas, dupla reserva em jarros
- [ ] Página de detalhe por meta/assinatura (hoje os links abrem Metas/Assinaturas)
