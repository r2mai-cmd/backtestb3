# Bancada B3
1. Descompacte o zip e envie **o conteúdo** para um repositório novo (branch `main`). Confira se `.github/workflows/dados.yml` foi junto (a pasta é oculta). Se não foi: Add file > Create new file, digite esse caminho e cole o conteúdo.
2. Settings > Pages > Source: **GitHub Actions**.
3. Actions > "Atualizar dados e publicar" > Run workflow.
4. O endereço do site aparece em Settings > Pages.

Ativos: edite `tickers.txt` (sem `.SA`).

## Como o backtest funciona
Sinal no fechamento, execução na abertura seguinte. Somente compra. Stop e alvo valem a partir do dia da entrada; se os dois forem tocados no mesmo dia, assume o stop. Preços ajustados do Yahoo Finance (fonte não oficial, pode falhar ou conter erros).

## Estratégias
O código recebe `d` (t, o, h, l, c, v), `p` (a, b) e `ind` (sma, ema, rsi, max, min, std) e devolve `comprar(i)` e `vender(i)`. Só rode código em que você confia.

Não é recomendação de investimento.
