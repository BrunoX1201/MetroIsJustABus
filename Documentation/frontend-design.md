# Direção visual do frontend

Revisão de 2026-12-05 com a skill `frontend-design`.

**Assunto:** uma rede fictícia de autocarros urbanos; a tarefa principal é encontrar a próxima viagem e regressar ao bilhete comprado. A linguagem visual parte do mapa de linhas e do quadro de partidas.

| Token | Valor | Papel |
|---|---|---|
| Azul de percurso | `#112d63` | Painéis de viagem e carteira |
| Azul de ação | `#246bff` | Controlo e seleção |
| Amarelo de sinal | `#ffbc53` | Veículo e ação principal |
| Papel frio | `#f3f7fc` | Fundo e respiro |
| Tinta | `#142747` | Texto principal |
| Cinza de paragem | `#60718a` | Informação secundária |

Outfit marca títulos, números de linha e horas. DM Sans serve a leitura e os controlos. A estrutura privilegia um quadro de partidas largo e legível, com sequência de paragens em cada viagem. O desenho da linha no painel inicial é o único movimento automático; responde a `prefers-reduced-motion`.

```
marca     Rede e horários    Bilhetes    Conta
┌──────────────────────┬──────────────────┐
│ promessa e próxima   │ percurso desenhado│
│ ação                 │ com veículo       │
└──────────────────────┴──────────────────┘
dia + linha
quadro de partidas e horas por paragem
cartões de linhas e paragens ordenadas
```

O primeiro rascunho usava estatísticas e cartões de avisos de demonstração. Foram removidos porque sugeriam operação em tempo real ainda inexistente. O frontend atual apresenta rede, conta, catálogo, compra e carteira ligados à API. Perturbações, validação e notificações só entram quando existirem dados reais dos serviços.
