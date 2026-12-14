#requires -Version 5.1
# 合成サンプル専用。日本語のため UTF-8 BOM のまま配布する。
[CmdletBinding()]
param()
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
if ($env:OS -ne 'Windows_NT' -or [Threading.Thread]::CurrentThread.ApartmentState -ne 'STA') {
    throw 'Windows PowerShell 5.1 の STA セッションで実行してください。'
}

function Assert-LocalPath([string]$Path) {
    if ($Path -notmatch '^[A-Za-z]:\\' -or [IO.DriveInfo]::new($Path.Substring(0, 3)).DriveType -ne 'Fixed') {
        throw '固定ローカルドライブを使用してください。'
    }
    $item = Get-Item -LiteralPath $Path -Force
    while ($null -ne $item) {
        if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'リンク経由では実行できません。' }
        if ($item.PSIsContainer) { $item = $item.Parent } else { $item = $item.Directory }
    }
}

function Get-PinnedInput([string]$Path, [string]$Expected) {
    Assert-LocalPath $Path
    # ハッシュ照合後の書き換えや差し替えを防ぎ、Office が閉じるまで保持する。
    $stream = [IO.File]::Open($Path, 'Open', 'Read', 'Read')
    try {
        $actual = (Get-FileHash -Algorithm SHA256 -InputStream $stream).Hash
        if ($actual -ne $Expected) { throw '同梱サンプルのハッシュが一致しません。' }
        return $stream
    } catch {
        $stream.Dispose()
        throw
    }
}

function Release-Reference($Com) {
    if ($null -ne $Com -and [Runtime.InteropServices.Marshal]::IsComObject($Com)) {
        [void][Runtime.InteropServices.Marshal]::ReleaseComObject($Com)
    }
}

function Confirm-Pdf([string]$Path) {
    $reader = [IO.File]::OpenRead($Path)
    try {
        $header = [byte[]]::new(5)
        if ($reader.Read($header, 0, 5) -ne 5 -or [Text.Encoding]::ASCII.GetString($header) -ne '%PDF-') {
            throw 'PDFの出力を確認できません。'
        }
    } finally { $reader.Dispose() }
    return (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash
}

function Export-Impact([string]$Path, [string]$Pdf) {
    $app = $books = $book = $sheets = $sheet = $null
    try {
        $app = New-Object -ComObject Excel.Application
        $books = $app.Workbooks
        if ($books.Count -ne 0) { throw '既にブックが開かれています。' }
        $app.EnableEvents = $false
        $app.AutomationSecurity = 3 # msoAutomationSecurityForceDisable
        if ($app.AutomationSecurity -ne 3) { throw 'Excelのマクロを無効化できません。' }
        $book = $books.Open($Path, 0, $true) # UpdateLinks=0, ReadOnly
        if (-not $book.ReadOnly) { throw '読み取り専用で開けません。' }
        $sheets = $book.Worksheets
        if ($sheets.Count -ne 1) { throw 'シート数が異なります。' }
        $sheet = $sheets.Item('影響調査表')
        $expected = [ordered]@{
            D3 = 'LAB-US-02　会員番号を8桁から12桁に拡張'
            C8 = '法人ごとに旧8桁と新12桁の対応表を管理する。旧番号のある会員のみ送信し、新規会員は保留する。'
            D16 = '対応表の旧番号を8桁のまま送信'
            D17 = '旧番号のない会員は保留し、件数を記録'
            B25 = '0.2'
            C25 = '実証用の送信条件を反映'
            D25 = 'LAB-TC-02　架空データによるモデル試験'
            E25 = '未承認'
        }
        foreach ($ref in $expected.Keys) {
            $cell = $sheet.Range($ref)
            try {
                if (-not [string]::Equals([string]$cell.Value2, $expected[$ref], [StringComparison]::Ordinal)) {
                    throw "セル $ref の値が一致しません。"
                }
            } finally { Release-Reference $cell }
        }
        if (Test-Path -LiteralPath $Pdf) { throw '出力先が存在します。' }
        $sheet.ExportAsFixedFormat(0, $Pdf, 0, $false, $false)
        return [ordered]@{ version = $app.Version; cells = @($expected.Keys); pdf = Confirm-Pdf $Pdf }
    } finally {
        try {
            Release-Reference $sheet
            Release-Reference $sheets
            if ($null -ne $book) { $book.Close($false) }
        } finally {
            try {
                if ($null -ne $books -and $books.Count -eq 0) { $app.Quit() }
            } finally {
                Release-Reference $book
                Release-Reference $books
                Release-Reference $app
            }
        }
    }
}

function Read-Slide($Slide, [string]$Expected) {
    $transition = $master = $theme = $colors = $accent = $shapes = $title = $frame = $range = $null
    try {
        $transition = $Slide.SlideShowTransition
        if ($transition.Hidden -ne 0) { throw '非表示スライドがあります。' }
        $master = $Slide.Master
        $theme = $master.Theme
        $colors = $theme.ThemeColorScheme
        $accent = $colors.Colors(5) # msoThemeAccent1
        if ($accent.RGB -ne 0x826015) { throw 'テーマのアクセント色が一致しません。' }
        $shapes = $Slide.Shapes
        $title = $shapes.Item('Title')
        $frame = $title.TextFrame
        $range = $frame.TextRange
        if ($range.Text -cne $Expected) { throw 'スライドの題名が一致しません。' }
        return [ordered]@{ title = $Expected; master = $master.Name; accent1 = '#156082' }
    } finally {
        foreach ($part in @($range, $frame, $title, $shapes, $accent, $colors, $theme, $master, $transition)) {
            Release-Reference $part
        }
    }
}

function Export-Briefing([string]$Path, [string]$Pdf) {
    $app = $decks = $deck = $slides = $null
    try {
        $app = New-Object -ComObject PowerPoint.Application
        $decks = $app.Presentations
        if ($decks.Count -ne 0) { throw '既にプレゼンテーションが開かれています。' }
        $app.AutomationSecurity = 3
        if ($app.AutomationSecurity -ne 3) { throw 'PowerPointのマクロを無効化できません。' }
        # 外部リンクを含まないハッシュ固定済みの資料だけを、読み取り専用・非表示で開く。
        $deck = $decks.Open($Path, -1, 0, 0)
        if ($deck.ReadOnly -ne -1) { throw '読み取り専用で開けません。' }
        $slides = $deck.Slides
        $titles = @('会員番号の12桁化', '旧番号がある会員だけを送信します', '切り替え前に確認すること')
        if ($slides.Count -ne $titles.Count) { throw 'スライド数が一致しません。' }
        $details = foreach ($i in 1..$slides.Count) {
            $slide = $slides.Item($i)
            try { Read-Slide $slide $titles[$i-1] } finally { Release-Reference $slide }
        }
        if (Test-Path -LiteralPath $Pdf) { throw '出力先が存在します。' }
        $deck.SaveAs($Pdf, 32, 0) # ppSaveAsPDF
        return [ordered]@{ version = $app.Version; slides = $details; pdf = Confirm-Pdf $Pdf }
    } finally {
        try {
            Release-Reference $slides
            if ($null -ne $deck) { $deck.Close() }
        } finally {
            try {
                if ($null -ne $decks -and $decks.Count -eq 0) { $app.Quit() }
            } finally {
                Release-Reference $deck
                Release-Reference $decks
                Release-Reference $app
            }
        }
    }
}

Assert-LocalPath $PSScriptRoot
$root = Join-Path $PSScriptRoot 'examples\membership'
$xlsx = Join-Path $root 'impact.xlsx'
$pptx = Join-Path $root 'briefing.pptx'
$xlsHash = '066f917ddd0c83415d8ec1f8430a9ed7f1f69c231cbda3d97bcad025d60f8d76'
$pptHash = '6c8499ef8eac855c090106105c2211fc7ef46b2acfae3e4011f2f30a3d4c8e20'
$temp = [IO.Path]::GetTempPath()
Assert-LocalPath $temp
$out = Join-Path $temp ('AI-SE 帳票確認 ' + [Guid]::NewGuid().ToString('N'))
$first = $second = $null
try {
    $first = Get-PinnedInput $xlsx $xlsHash
    $second = Get-PinnedInput $pptx $pptHash
    if (Get-Process -Name EXCEL, POWERPNT -ErrorAction SilentlyContinue) {
        throw '既存作業の保護のため、ExcelとPowerPointを終了してから再実行してください。'
    }
    [void](New-Item -ItemType Directory -Path $out)
    Write-Host "検証先 $out"
    $excel = Export-Impact $xlsx (Join-Path $out 'impact.pdf')
    $powerpoint = Export-Briefing $pptx (Join-Path $out 'briefing.pdf')
    $report = [ordered]@{
        checkedUtc = [DateTime]::UtcNow.ToString('o')
        hostVersion = [Environment]::OSVersion.VersionString
        powershell = $PSVersionTable.PSVersion.ToString()
        xlsx = $xlsHash
        pptx = $pptHash
        excel = $excel
        powerpoint = $powerpoint
        visualCheck = '未実施'
        humanAcceptance = '未承認'
    }
    $stream = [IO.File]::Open((Join-Path $out 'report.json'), 'CreateNew', 'Write', 'None')
    try {
        $bytes = [Text.Encoding]::UTF8.GetBytes(($report | ConvertTo-Json -Depth 6))
        $stream.Write($bytes, 0, $bytes.Length)
    } finally { $stream.Dispose() }
} finally {
    if ($null -ne $second) { $second.Dispose() }
    if ($null -ne $first) { $first.Dispose() }
}
