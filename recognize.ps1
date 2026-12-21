# Read only numeric pen packets from stdin. The Windows Ink recognizer runs locally.
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
$recognizers = New-Object -ComObject msinkaut.InkRecognizers
$recognizer = $recognizers.GetDefaultRecognizer(2052)
function Read-InkGroup($indices, $count) {
    $ink = New-Object -ComObject msinkaut.InkObject
    foreach ($index in $indices) {
        $packet = [int[]]$inputInk.strokes[$index]
        if ($packet.Length -ge 4) {
            $null = $ink.CreateStroke($packet, $null)
        }
    }
    if (!$ink.Strokes.Count) { return '' }
    $context = $recognizer.CreateRecognizerContext()
    $context.Strokes = $ink.Strokes
    $status = 0
    $result = $context.Recognize([ref]$status)
    if (!$result) { return '' }
    if ($count -eq 1) { return $result.TopString }
    return ($result.AlternatesFromSelection(0,-1,$count) | ForEach-Object { $_.String }) -join '|'
}
while ($null -ne ($line = [Console]::ReadLine())) {
    try {
        $inputInk = $line | ConvertFrom-Json
        $whole = Read-InkGroup (0..($inputInk.strokes.Count-1)) 1
        $parts = foreach ($group in $inputInk.groups) { Read-InkGroup $group 5 }
        $out = @{ whole=$whole; alternatives=@($parts) } | ConvertTo-Json -Compress
        [Console]::WriteLine($out)
    } catch { [Console]::WriteLine('null') }
}
