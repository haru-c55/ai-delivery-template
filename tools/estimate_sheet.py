# /// script
# requires-python = ">=3.11"
# dependencies = ["openpyxl==3.1.5", "defusedxml==0.7.1"]
# ///
"""見積書の量から、単価を入れると金額が出るExcelを作る。"""

import json
import sys
from pathlib import Path

from openpyxl import Workbook
from openpyxl.formatting.rule import FormulaRule
from openpyxl.styles import Font, PatternFill
from openpyxl.worksheet.datavalidation import DataValidation

from review_sheet import FONT, INPUT, sheet

CASES = ["少なめ", "標準", "多め"]
MISSING = PatternFill("solid", bgColor="F8C9C4")
YEN = "#,##0"


def number(value):
    value = str(value or "").replace(",", "").strip()
    return float(value) if value else None


def put(ws, ref, value, fmt=YEN, fill=None):
    ws[ref].value = value
    ws[ref].number_format = fmt
    if fill:
        ws[ref].fill = fill


def need(ws, area, formula):
    ws.conditional_formatting.add(area, FormulaRule(formula=[formula], fill=MISSING))


def build(source, target):
    data = json.loads(Path(source).read_text(encoding="utf-8"))
    book = Workbook()
    book.remove(book.active)
    label = f"{data['title']}　{data['id']} v{data['version']}　取扱注意: 単価を含む。税抜き"
    terms = {t["項目"]: number(t["値"]) for t in data["terms"]}
    labor, running = data["labor"], data["running"]
    last, end = 3 + len(labor), 3 + len(running)

    total = sheet(book, "合計", label, ["項目", *CASES, "説明"], [34, 18, 18, 18, 60], [
        ["要件定義（別枠）", "", "", "", "先に契約し、終わったら開発を見直す"],
        ["設計から公開まで", "", "", "", "要件定義のほかの工程の合計"],
        ["予備費", "", "", "", "設計から公開までに、「条件」の割合を掛ける"],
        ["初めの費用の合計", "", "", "", "上の3つの合計"],
        ["動かし続ける費用（1か月）", "", "", "", "月数が空の行の合計"],
        ["動かし続ける費用（全期間）", "", "", "", "開発期間だけの費用や、1回だけの費用も含む"],
        ["総額", "", "", "", "初めの費用と、動かし続ける費用の合計"],
        ["単価や条件の未入力", "", "", "", "0でなければ、金額は未完成"],
    ])
    roles = list(dict.fromkeys(r["役割"] for r in labor))
    prices = sheet(book, "単価", label, ["役割", "1人日の単価（円）"], [30, 22], [[r, ""] for r in roles], ("1人日の単価（円）",))
    need(prices, f"B4:B{3 + len(roles)}", "LEN(B4)=0")
    for i in range(len(roles)):
        put(prices, f"B{4 + i}", None)

    cond = sheet(book, "条件", label, ["項目", "値"], [34, 16],
                 [["運用の年数", ""], ["予備費の割合", ""], ["1ドルの円（ドルの単価があるとき）", ""]], ("値",))
    put(cond, "B4", terms.get("運用の年数"), "0.0")
    reserve = terms.get("予備費の割合（%）")
    put(cond, "B5", None if reserve is None else reserve / 100, "0%")
    put(cond, "B6", None, "#,##0.00")
    need(cond, "B4:B5", "LEN(B4)=0")

    head = ["番号", "工程", "作業", "役割", *(f"{c}（人日）" for c in CASES), "根拠", "単価", *(f"{c}（円）" for c in CASES)]
    ws = sheet(book, "開発と体制", label, head, [7, 13, 32, 17, 10, 10, 10, 30, 12, 15, 15, 15],
               [[r["番号"], r["工程"], r["作業"], r["役割"], "", "", "", r["根拠"], "", "", "", ""] for r in labor])
    for n, row in enumerate(labor, 4):
        for col, case in zip("EFG", CASES, strict=True):
            put(ws, f"{col}{n}", number(row[case]), "0.0")
        put(ws, f"I{n}", f"=SUMIF(単価!$A$4:$A${3 + len(roles)},D{n},単価!$B$4:$B${3 + len(roles)})")
        for col, days in zip("JKL", "EFG", strict=True):
            put(ws, f"{col}{n}", f"={days}{n}*$I{n}")

    head = ["番号", "分類", "環境", "項目", "単位", *CASES, "月数", "通貨", "単価", *(f"{c}（1か月、円）" for c in CASES), *(f"{c}（全期間、円）" for c in CASES), "量の根拠", "単価の出典", "確認日"]
    ws = sheet(book, "動かし続ける費用", label, head, [7, 13, 9, 26, 12, 9, 9, 9, 8, 8, 13, 15, 15, 15, 15, 15, 15, 32, 28, 12],
               [[r["番号"], r["分類"], r["環境"], r["項目"], r["単位"], "", "", "", "", "円", "", "", "", "", "", "", "", r["量の根拠"], r["単価の出典"], r["確認日"]] for r in running],
               ("通貨", "単価"))
    for n, row in enumerate(running, 4):
        for col, case in zip("FGH", CASES, strict=True):
            put(ws, f"{col}{n}", number(row[case]), "General")
        months = number(row["月数"])
        put(ws, f"I{n}", "=条件!$B$4*12" if months is None else months, "0")
        put(ws, f"K{n}", None, "#,##0.00", INPUT)
        for month, whole, qty in zip("LMN", "OPQ", "FGH", strict=True):
            put(ws, f"{month}{n}", f'={qty}{n}*$K{n}*IF($J{n}="ドル",条件!$B$6,1)')
            put(ws, f"{whole}{n}", f"={month}{n}*$I{n}")
    if running:
        rule = DataValidation(type="list", formula1='"円,ドル"', allow_blank=False, showErrorMessage=True)
        ws.add_data_validation(rule)
        rule.add(f"J4:J{end}")
        need(ws, f"K4:K{end}", "LEN(K4)=0")

    # 空の月数（＝運用の年数だけ続くもの）だけを、1か月の合計に入れる
    steady = [n for n, r in enumerate(running, 4) if number(r["月数"]) is None]
    for col, yen, month, whole in zip("BCD", "JKL", "LMN", "OPQ", strict=True):
        put(total, f"{col}4", f'=SUMIF(開発と体制!$B$4:$B${last},"要件定義",開発と体制!{yen}4:{yen}{last})')
        put(total, f"{col}5", f"=SUM(開発と体制!{yen}4:{yen}{last})-{col}4")
        put(total, f"{col}6", f"={col}5*条件!$B$5")
        put(total, f"{col}7", f"=SUM({col}4:{col}6)")
        put(total, f"{col}8", "=" + ("+".join(f"動かし続ける費用!{month}{n}" for n in steady) or "0"))
        put(total, f"{col}9", f"=SUM(動かし続ける費用!{whole}4:{whole}{max(end, 4)})")
        put(total, f"{col}10", f"={col}7+{col}9")
    dollars = f'IF(AND(COUNTIF(動かし続ける費用!J4:J{max(end, 4)},"ドル")>0,LEN(条件!B6)=0),1,0)'
    blank = f"+COUNTBLANK(動かし続ける費用!K4:K{end})" if running else ""
    put(total, "B11", f"=COUNTBLANK(単価!B4:B{3 + len(roles)})+COUNTBLANK(条件!B4:B5)+{dollars}{blank}", "0")
    need(total, "B11", "B11>0")
    for ref in ("A7", "B7", "C7", "D7", "A10", "B10", "C10", "D10"):
        total[ref].font = Font(name=FONT, size=10, bold=True)
    book.properties.creator = ""
    book.properties.title = f"{data['id']} 見積もり"
    book.calculation.fullCalcOnLoad = True
    book.save(target)


if __name__ == "__main__":
    build(*sys.argv[1:])
