# B3 Lab — Strategy & Backtesting

Ambiente web de pesquisa quantitativa para ações brasileiras, inspirado no fluxo de trabalho do WealthLab.

## Publicação

O GitHub Pages deste repositório usa a pasta **docs/**. O site está em `docs/index.html` e pode ser acessado em https://r2mai-cmd.github.io/backtestb3/.

## Dados históricos

- O catálogo de ativos vem do arquivo aberto da Lummios, filtrado para `classe=acao` (sem misturar FIIs), sob licença CC BY 4.0.
- As cotações diárias ajustadas são obtidas pelo Yahoo Finance através do pacote yfinance. Esta é uma fonte não oficial da B3 e pode conter indisponibilidades, lacunas ou erros.
- O coletor mantém até quatro anos de dados por símbolo: três anos para backtests e um ano adicional para aquecimento de indicadores.
- Os arquivos ficam em `docs/data/TICKER.csv`, com catálogo em `docs/data/index.json`.
- O GitHub Actions atualiza a base em dias úteis após o pregão e também pode ser executado manualmente pela aba Actions.

## Estratégias disponíveis

RSI(2) Mean Reversion, cruzamento de médias, rompimento Donchian, Bollinger Reversion e Momentum/ROC. O motor gera o sinal no fechamento e executa na abertura seguinte. Comissões e slippage são aplicados nas execuções; stop e alvo são avaliados pelas máximas/mínimas diárias. Se stop e alvo forem tocados no mesmo candle, o stop tem prioridade.

## Limitações importantes

Backtests diários, sem execução intradiária, sem modelagem de liquidez/impacto de mercado, sem eventos corporativos explícitos além dos preços ajustados e sem ordens reais. Os resultados dependem da qualidade do provedor de preços. Use para pesquisa; não constitui recomendação de investimento.

Dados de universo: Lummios, versão vigente no momento da coleta, licença CC BY 4.0 (https://developers.lummios.com.br/dados-abertos.html). Cotações: Yahoo Finance.
