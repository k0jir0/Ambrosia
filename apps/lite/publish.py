"""Package the Next export and its local assets without an image or CSS server."""

from pathlib import Path
from shutil import copy2, copytree

lite = Path(__file__).resolve().parent
web = lite.parent / "web"
out = lite / "out"
export = web / "lite" / "out"

market_path = Path("markets", "AAPL", "index.html")
market = (export / market_path).read_text(encoding="utf-8")
if market.count("<head>") != 1:
    raise ValueError("Cannot attach the offline market layout: expected one HTML head.")
market = market.replace(
    'class="recharts-responsive-container" style="width:100%;height:100%;min-width:0"',
    'class="recharts-responsive-container"',
)

copytree(export, out, dirs_exist_ok=True)
for asset in ("logo.png", "ambrosia-decision-path.png"):
    copy2(web / "public" / asset, out / asset)
copy2(lite / "market-layout.css", out / "market-layout.css")
# Put the static stylesheet before Next's managed head elements. It stays in
# place through hydration and does not change any content-hashed Next asset.
(out / market_path).write_text(
    market.replace("<head>", '<head><link rel="stylesheet" href="/market-layout.css">', 1),
    encoding="utf-8",
)
