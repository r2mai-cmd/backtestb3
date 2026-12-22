import json, datetime, pathlib
import yfinance as yf

pasta = pathlib.Path("data"); pasta.mkdir(exist_ok=True)
ok = []
for t in pathlib.Path("tickers.txt").read_text().split():
    try:
        df = yf.Ticker(t + ".SA").history(period="5y", auto_adjust=True).dropna()
        if df.empty:
            print("sem dados:", t); continue
        linhas = [[i.strftime("%Y-%m-%d"), round(r.Open, 4), round(r.High, 4), round(r.Low, 4), round(r.Close, 4), int(r.Volume)] for i, r in df.iterrows()]
        (pasta / f"{t}.json").write_text(json.dumps(linhas))
        ok.append(t); print(t, len(linhas), linhas[0][0], linhas[-1][0])
    except Exception as e:
        print("erro:", t, e)
if not ok:
    raise SystemExit("Nenhum ativo baixado")
(pasta / "index.json").write_text(json.dumps({"atualizado": str(datetime.date.today()), "ativos": ok}))
