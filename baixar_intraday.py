#!/usr/bin/env python3
"""Coleta candles intradiários de 5 minutos para o B3 Lab.

A partir da série-base de 5 minutos, o navegador agrega os períodos de
10, 15, 30, 60 e 120 minutos. O Yahoo Finance limita a janela intradiária;
por segurança, o script consulta apenas os últimos 59 dias corridos.

Fonte não oficial da B3: Yahoo Finance via yfinance.
"""
from __future__ import annotations

import argparse
import json
import logging
import time
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

import pandas as pd
import yfinance as yf

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "docs" / "data"
INTRADAY = DATA / "intraday"
CATALOG = DATA / "index.json"
INTRADAY_CATALOG = INTRADAY / "index.json"
TZ = ZoneInfo("America/Sao_Paulo")

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(message)s",
)


def read_daily_universe() -> list[dict]:
    if not CATALOG.exists():
        raise RuntimeError("Catálogo diário não encontrado em docs/data/index.json")
    data = json.loads(CATALOG.read_text(encoding="utf-8"))
    assets = data.get("assets", [])
    # Mantém ativos já representados na base diária; o provedor pode não
    # oferecer candles intradiários para todos eles.
    return [
        item for item in assets
        if item.get("ticker") and int(item.get("rows", 0) or 0) >= 30
    ]


def extract_frame(download: pd.DataFrame, symbol: str) -> pd.DataFrame:
    if download is None or download.empty:
        return pd.DataFrame()

    frame = download
    if isinstance(download.columns, pd.MultiIndex):
        level0 = download.columns.get_level_values(0)
        level1 = download.columns.get_level_values(1)
        if symbol in level0:
            frame = download[symbol]
        elif symbol in level1:
            frame = download.xs(symbol, axis=1, level=1)
        else:
            return pd.DataFrame()

    required = ["Open", "High", "Low", "Close", "Volume"]
    if not all(column in frame.columns for column in required):
        return pd.DataFrame()
    return frame[required].copy()


def normalise_frame(frame: pd.DataFrame) -> pd.DataFrame:
    if frame is None or frame.empty:
        return pd.DataFrame()

    frame = frame.dropna(subset=["Open", "High", "Low", "Close"]).copy()
    idx = pd.DatetimeIndex(frame.index)
    if idx.tz is not None:
        # Normaliza os horários para o fuso de negociação brasileiro.
        idx = idx.tz_convert(TZ).tz_localize(None)
    frame.index = idx
    frame = frame[~frame.index.duplicated(keep="last")].sort_index()

    out = pd.DataFrame({
        "datetime": frame.index.strftime("%Y-%m-%d %H:%M:%S"),
        "open": pd.to_numeric(frame["Open"], errors="coerce"),
        "high": pd.to_numeric(frame["High"], errors="coerce"),
        "low": pd.to_numeric(frame["Low"], errors="coerce"),
        "close": pd.to_numeric(frame["Close"], errors="coerce"),
        "volume": pd.to_numeric(frame["Volume"], errors="coerce").fillna(0),
    })
    out = out.dropna(subset=["open", "high", "low", "close"])
    out = out[out["close"] > 0]
    out["volume"] = out["volume"].astype("int64")
    return out.reset_index(drop=True)


def load_existing_metadata() -> dict[str, dict]:
    if not INTRADAY_CATALOG.exists():
        return {}
    try:
        data = json.loads(INTRADAY_CATALOG.read_text(encoding="utf-8"))
        return {
            item["ticker"]: item
            for item in data.get("assets", [])
            if item.get("ticker")
        }
    except Exception:
        return {}


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--days", type=int, default=59)
    parser.add_argument("--chunk-size", type=int, default=10)
    parser.add_argument("--max-assets", type=int, default=500)
    parser.add_argument("--pause", type=float, default=1.5)
    args = parser.parse_args()

    if not 1 <= args.days <= 59:
        parser.error("--days deve ficar entre 1 e 59 para respeitar a janela do provedor")
    if args.chunk_size < 1 or args.max_assets < 1:
        parser.error("--chunk-size e --max-assets devem ser positivos")

    INTRADAY.mkdir(parents=True, exist_ok=True)
    assets = read_daily_universe()[:args.max_assets]
    if not assets:
        raise RuntimeError("O catálogo diário não contém ativos para consultar.")

    old_metadata = load_existing_metadata()
    available: dict[str, dict] = {}
    failed: list[dict] = []
    now = datetime.now(TZ)
    end_date = (now + timedelta(days=1)).date()
    start_date = (now - timedelta(days=args.days)).date()

    logging.info(
        "Coletando candles de 5 minutos de %s a %s para até %s ativos.",
        start_date, end_date, len(assets)
    )

    tickers = [item["ticker"] for item in assets]
    names = {item["ticker"]: item.get("name", item["ticker"]) for item in assets}

    for offset in range(0, len(tickers), args.chunk_size):
        chunk = tickers[offset:offset + args.chunk_size]
        symbols = [ticker + ".SA" for ticker in chunk]
        logging.info(
            "Lote %s/%s: %s",
            offset // args.chunk_size + 1,
            (len(tickers) + args.chunk_size - 1) // args.chunk_size,
            ", ".join(chunk),
        )

        try:
            raw = yf.download(
                symbols,
                start=start_date.isoformat(),
                end=end_date.isoformat(),
                interval="5m",
                auto_adjust=True,
                group_by="ticker",
                threads=True,
                progress=False,
                prepost=False,
                timeout=45,
            )
        except Exception as exc:
            logging.warning("Falha no lote: %s", exc)
            raw = pd.DataFrame()

        for ticker in chunk:
            symbol = ticker + ".SA"
            try:
                frame = extract_frame(raw, symbol)
                if frame.empty:
                    failed.append({"ticker": ticker, "reason": "sem candles de 5 minutos"})
                    continue

                out = normalise_frame(frame)
                if len(out) < 100:
                    failed.append({"ticker": ticker, "reason": "menos de 100 candles intradiários"})
                    continue

                path = INTRADAY / f"{ticker}_5m.csv"
                out.to_csv(path, index=False, float_format="%.4f")
                available[ticker] = {
                    "ticker": ticker,
                    "name": names.get(ticker, ticker),
                    "rows": int(len(out)),
                    "start": out["datetime"].iloc[0],
                    "end": out["datetime"].iloc[-1],
                    "file": f"{ticker}_5m.csv",
                    "base_interval": "5m",
                    "derived_intervals": ["10m", "15m", "30m", "60m", "120m"],
                }
                logging.info("%s: %s candles, %s → %s",
                             ticker, len(out), out["datetime"].iloc[0], out["datetime"].iloc[-1])
            except Exception as exc:
                logging.warning("%s: %s", ticker, exc)
                failed.append({"ticker": ticker, "reason": str(exc)[:180]})

        if args.pause:
            time.sleep(args.pause)

    # Se um ticker falhar temporariamente, conserva a última versão existente.
    for ticker, metadata in old_metadata.items():
        path = INTRADAY / f"{ticker}_5m.csv"
        if ticker not in available and path.exists():
            available[ticker] = metadata

    catalog = {
        "updated": now.date().isoformat(),
        "source": "Yahoo Finance via yfinance · fonte não oficial da B3",
        "base_interval": "5m",
        "derived_intervals": ["5m", "10m", "15m", "30m", "60m", "120m"],
        "lookback_days": args.days,
        "timezone": "America/Sao_Paulo",
        "assets_count": len(available),
        "assets": sorted(available.values(), key=lambda item: item["ticker"]),
        "failed_count": len(failed),
        "failed": failed[:500],
    }
    INTRADAY_CATALOG.write_text(
        json.dumps(catalog, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )

    logging.info(
        "Concluído: %s ativos com candles intradiários; %s falhas nesta execução.",
        len(available), len(failed)
    )
    if not available:
        raise SystemExit("Nenhum CSV intradiário disponível após a coleta.")


if __name__ == "__main__":
    main()
