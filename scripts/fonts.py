"""화면에 쓰는 글자를 글꼴마다 파일 하나로 합친다. app/fonts/*.woff2를 만든다.

원래 글꼴은 한글을 조각 90개로 나눠 두어서, 처음 온 사람이 20개 넘게 받았다. 화면에 적힌 글자와
자주 쓰는 한글을 한 파일에 담고, 거기 없는 글자만 원래 조각에서 받는다(app/globals.css).
배포할 때는 돌리지 않는다. 화면에 드문 글자를 새로 썼거나 글꼴을 올렸을 때 다시 돌린다.

    pip install fonttools brotli
    python3 scripts/fonts.py
"""

import re
from io import BytesIO
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

ROOT = Path(__file__).resolve().parent.parent
MODULES = ROOT / "node_modules"
PRETENDARD = MODULES / "pretendard/dist/web/variable"
# 조각은 드물게 쓰는 글자부터 적혀 있다. 뒤의 20개면 일상 글에 나오는 한글이 거의 다 있다.
COMMON_SLICES = 20
# 휴대폰 자판이 따옴표를 저절로 둥글게 바꾸고, 질문에 자주 섞여 나오는 기호다.
SYMBOLS = "‘’“”…·–—×÷±°℃²₩€→←↑↓♡♥☆★○●◎※"


def common_characters() -> set[int]:
    css = (PRETENDARD / "pretendardvariable-dynamic-subset.css").read_text()
    found: set[int] = set()
    for line in re.findall(r"unicode-range:\s*([^;]+);", css)[-COMMON_SLICES:]:
        for part in line.split(","):
            first, _, last = part.strip()[2:].partition("-")
            found.update(range(int(first, 16), int(last or first, 16) + 1))
    return found


def screen_characters() -> set[int]:
    files = [f for folder in ("app", "components", "lib") for f in (ROOT / folder).rglob("*.ts*")]
    return {ord(c) for f in files for c in f.read_text()}


def write(font: TTFont, family: str, file: str, characters: set[int]) -> None:
    options = subset.Options()
    options.layout_features = ["kern", "liga", "calt", "ccmp", "locl", "mark", "mkmk", "tnum"]
    options.hinting = False
    options.name_IDs = [0, 13, 14]  # 저작권과 라이선스는 남긴다.
    if "fvar" in font:
        font["fvar"].instances = []  # 굵기마다 붙은 원래 이름
    subsetter = subset.Subsetter(options)
    subsetter.populate(unicodes=characters)
    subsetter.subset(font)
    # 라이선스가 고친 글꼴에 원래 이름을 쓰지 못하게 한다(app/fonts/LICENSE-*.txt).
    names = {1: family, 2: "Regular", 3: family, 4: family, 6: family.replace(" ", "")}
    for name_id, text in names.items():
        font["name"].setName(text, name_id, 3, 1, 0x409)
    font.flavor = "woff2"
    path = ROOT / "app/fonts" / file
    font.save(path)
    print(f"{path.relative_to(ROOT)}: 글자 {len(font.getBestCmap())}개, {path.stat().st_size // 1024}KB")


characters = common_characters() | screen_characters() | {ord(c) for c in SYMBOLS}
characters |= set(range(0x20, 0x7F)) | set(range(0x3131, 0x3164))  # 영문과 ㅋ, ㅠ 같은 낱자
sans = TTFont(PRETENDARD / "woff2/PretendardVariable.woff2")
# 화면은 굵기를 400에서 700까지만 쓴다. 줄인 글꼴은 저장했다가 다시 읽어야 글자를 고를 수 있다.
narrow = BytesIO()
instancer.instantiateVariableFont(sans, {"wght": (400, 700)}).save(narrow)
write(TTFont(narrow), "NaeAI Sans", "sans.woff2", characters)
gaegu = MODULES / "@fontsource/gaegu/files/gaegu-korean-700-normal.woff2"
write(TTFont(gaegu), "NaeAI Hand", "hand.woff2", characters)
