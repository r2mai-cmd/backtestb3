#!/usr/bin/env python3
"""Baixa barras diárias ajustadas de ações da B3 para o B3 Lab.

Universo: CSV aberto da Lummios (somente classe=acao, CC BY 4.0).
Cotações: Yahoo Finance/yfinance (fonte não oficial da B3).
Armazena quatro anos: três para testes e um para aquecimento de indicadores.
"""
from __future__ import annotations
import argparse, csv, io, json, logging, time
from datetime import date, timedelta
from pathlib import Path
import pandas as pd
import requests
import yfinance as yf

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "docs" / "data"
UNIVERSE_URL = "https://developers.lummios.com.br/dados/universo-ativos.csv"
HEADERS = {"User-Agent": "Mozilla/5.0 (compatible; B3Lab/1.0; personal research)"}
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")


def universe() -> list[dict[str, str]]:
    try:
        response = requests.get(UNIVERSE_URL, headers=HEADERS, timeout=40)
        response.raise_for_status()
        rows = csv.DictReader(io.StringIO(response.content.decode("utf-8-sig")))
        items = []
        for row in rows:
            ticker = (row.get("ticker") or "").strip().upper()
            classe = (row.get("classe") or "").strip().lower()
            if ticker and classe in {"acao", "ação", "stock"}:
                items.append({"ticker": ticker, "name": (row.get("nome") or ticker).strip()})
        if items:
            logging.info("Universo aberto: %s ações", len(items))
            return sorted({x["ticker"]: x for x in items}.values(), key=lambda x: x["ticker"])
    except Exception as exc:
        logging.warning("Não consegui consultar o universo aberto: %s", exc)
    tickers_file = ROOT / "tickers.txt"
    if tickers_file.exists():
        return [{"ticker": t.upper(), "name": t.upper()}
                for t in tickers_file.read_text(encoding="utf-8").split()]
    raise RuntimeError("Não foi possível obter o universo de ações.")


def extract_frame(download: pd.DataFrame, ticker: str) -> pd.DataFrame:
    if download is None or download.empty:
        return pd.DataFrame()
    frame = download
    if isinstance(download.columns, pd.MultiIndex):
        level0, level1 = download.columns.get_level_values(0), download.columns.get_level_values(1)
        if ticker in level0:
            frame = download[ticker]
        elif ticker in level1:
            frame = download.xs(ticker, axis=1, level=1)
        else:
            return pd.DataFrame()
    required = ["Open", "High", "Low", "Close", "Volume"]
    return frame[required].copy() if all(c in frame.columns for c in required) else pd.DataFrame()


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--chunk-size", type=int, default=15)
    parser.add_argument("--max-assets", type=int, default=1500)
    parser.add_argument("--years", type=int, default=4)
    parser.add_argument("--pause", type=float, default=1.5)
    args = parser.parse_args()
    if args.chunk_size < 1 or args.years < 1:
        parser.error("--chunk-size e --years devem ser positivos")

    DATA.mkdir(parents=True, exist_ok=True)
    items = universe()[:args.max_assets]
    names = {x["ticker"]: x["name"] for x in items}
    tickers = list(dict.fromkeys([x["ticker"] for x in items] + ["BOVA11"]))
    cutoff = date.today() - timedelta(days=365 * args.years)
    success, failed = [], []

    for start in range(0, len(tickers), args.chunk_size):
        chunk = tickers[start:start + args.chunk_size]
        logging.info("Lote %s/%s: %s", start // args.chunk_size + 1,
                     (len(tickers) + args.chunk_size - 1) // args.chunk_size, ", ".join(chunk))
        try:
            raw = yf.download(
                [t + ".SA" for t in chunk], period=f"{args.years}y", interval="1d",
                auto_adjust=True, group_by="ticker", threads=True, progress=False, timeout=45
            )
        except Exception as exc:
            logging.warning("Falha no lote: %s", exc)
            raw = pd.DataFrame()

        for ticker in chunk:
            try:
                frame = extract_frame(raw, ticker + ".SA")
                if frame.empty:
                    failed.append({"ticker": ticker, "reason": "sem dados do provedor"})
                    continue
                frame = frame.dropna(subset=["Close"])
                frame.index = pd.to_datetime(frame.index).tz_localize(None)
                frame = frame[frame.index.date >= cutoff]
                if frame.empty:
                    failed.append({"ticker": ticker, "reason": "sem barras no período"})
                    continue
                frame.index.name = "date"
                frame = frame.reset_index()
                frame["date"] = pd.to_datetime(frame["date"]).dt.strftime("%Y-%m-%d")
                for col in ["Open", "High", "Low", "Close"]:
                    frame[col] = pd.to_numeric(frame[col], errors="coerce").round(4)
                frame["Volume"] = pd.to_numeric(frame["Volume"], errors="coerce").fillna(0).astype("int64")
                frame = frame.dropna(subset=["Open", "High", "Low", "Close"])
                out = frame.rename(columns={"Open":"open","High":"high","Low":"low","Close":"close","Volume":"volume"})
                out.to_csv(DATA / f"{ticker}.csv", index=False, float_format="%.4f")
                success.append({"ticker":ticker,"name":names.get(ticker,ticker),"rows":int(len(out)),
                    "start":out["date"].iloc[0],"end":out["date"].iloc[-1],"file":f"{ticker}.csv"})
            except Exception as exc:
                logging.warning("%s: %s", ticker, exc)
                failed.append({"ticker":ticker,"reason":str(exc)[:160]})
        if args.pause:
            time.sleep(args.pause)

    # Preserva CSVs anteriores quando o provedor falha temporariamente.
    by_ticker = {x["ticker"]: x for x in success}
    for ticker in tickers:
        path = DATA / f"{ticker}.csv"
        if ticker in by_ticker or not path.exists():
            continue
        try:
            old = pd.read_csv(path)
            if not old.empty:
                by_ticker[ticker] = {"ticker":ticker,"name":names.get(ticker,ticker),"rows":len(old),
                    "start":str(old["date"].iloc[0]),"end":str(old["date"].iloc[-1]),"file":path.name}
        except Exception:
            pass
    catalog = {"updated":date.today().isoformat(),"source":"Lummios · CC BY 4.0",
        "provider":"Yahoo Finance via yfinance · adjusted daily OHLCV","stored_years":args.years,
        "test_window_years":3,"assets":sorted(by_ticker.values(),key=lambda x:x["ticker"]),
        "failed_count":len(failed),"failed":failed[:250]}
    (DATA/"index.json").write_text(json.dumps(catalog,ensure_ascii=False,indent=2),encoding="utf-8")
    logging.info("Pronto: %s ativos catalogados; %s falhas.",len(catalog["assets"]),len(failed))
    if not catalog["assets"]:
        raise SystemExit("Nenhum histórico disponível. Verifique o provedor e tente novamente.")

if __name__ == "__main__":
    main()
