# Builds Humwave's deep sample instruments from free SFZ sample libraries.
# Reads an .sfz mapping, converts every sample it uses to compact lossless FLAC (16-bit, 44.1 kHz,
# trimmed after it fades out) and writes samples/<name>/instrument.json for js/audio/sampler.js.
#
# Usage (FFmpeg must be on PATH or passed with -Ffmpeg):
#   .\tools\build-samples.ps1 -Sfz <file.sfz> -Name guitar-electric -MaxSeconds 6 -Mono
#   add -Release <release.sfz> when the release noises live in a separate mapping.
param(
  [Parameter(Mandatory)] [string] $Sfz,
  [Parameter(Mandatory)] [string] $Name,
  [string] $Release = '',
  [string] $Ffmpeg = 'ffmpeg',
  [double] $MaxSeconds = 8,
  [switch] $Mono,
  [switch] $TaperByPitch,     # high notes die away sooner on a real piano: keep them shorter
  [string] $SampleRoot = '',   # folder the sample paths are relative to (default: the sfz's default_path)
  [int] $SkipVelBelow = 0,     # drop layers whose top velocity is below this (e.g. extra filtered copies)
  [int] $KeyMin = 0, [int] $KeyMax = 127
)
$ErrorActionPreference = 'Stop'
$out = Join-Path $PSScriptRoot "..\samples\$Name"
New-Item -ItemType Directory -Force $out | Out-Null

$PCS = @{ c = 0; d = 2; e = 4; f = 5; g = 7; a = 9; b = 11 }
function Key($v) {
  if ($v -match '^-?\d+$') { return [int]$v }
  if ($v -match '^([a-gA-G])([#b]?)(-?\d)$') {
    $pc = $PCS[$matches[1].ToLower()]
    if ($matches[2] -eq '#') { $pc++ } elseif ($matches[2] -eq 'b') { $pc-- }
    return ([int]$matches[3] + 1) * 12 + $pc
  }
  throw "Unknown key '$v'"
}

# Read an sfz file with #define and #include expanded, comments removed.
function Expand-Sfz($path, $defines) {
  $dir = Split-Path $path
  $text = New-Object System.Text.StringBuilder
  foreach ($line in [IO.File]::ReadAllLines($path)) {
    $l = ($line -replace '//.*$', '')
    if ($l -match '^\s*#define\s+(\$\w+)\s+(.*?)\s*$') { $defines[$matches[1]] = $matches[2]; continue }
    foreach ($k in ($defines.Keys | Sort-Object Length -Descending)) { $l = $l.Replace($k, $defines[$k]) }
    if ($l -match '^\s*#include\s+"(.+)"') {
      [void]$text.AppendLine((Expand-Sfz (Join-Path $dir $matches[1]) $defines)); continue
    }
    [void]$text.AppendLine($l)
  }
  return $text.ToString()
}

# Turn sfz text into a flat list of regions with all inherited opcodes.
function Parse-Sfz($path) {
  $text = Expand-Sfz $path @{}
  $scopes = @{ control = @{}; global = @{}; master = @{}; group = @{} }
  $regions = New-Object System.Collections.ArrayList
  $cur = $null; $level = $null
  $tokens = [regex]::Matches($text, '<(\w+)>|(\w+)=((?:(?!\s+\w+=|\s*<|\r|\n).)*)')
  foreach ($t in $tokens) {
    if ($t.Groups[1].Success) {
      $h = $t.Groups[1].Value
      if ($cur -and $level -eq 'region') { [void]$regions.Add($cur) }
      switch ($h) {
        'control' { $scopes.control = @{}; $level = 'control'; $cur = $scopes.control }
        'global' { $scopes.global = @{}; $scopes.master = @{}; $scopes.group = @{}; $level = 'global'; $cur = $scopes.global }
        'master' { $scopes.master = @{}; $scopes.group = @{}; $level = 'master'; $cur = $scopes.master }
        'group' { $scopes.group = @{}; $level = 'group'; $cur = $scopes.group }
        'region' {
          $r = @{}
          foreach ($s in 'global', 'master', 'group') { foreach ($k in $scopes[$s].Keys) { $r[$k] = $scopes[$s][$k] } }
          $r['__path'] = $scopes.control['default_path']
          $level = 'region'; $cur = $r
        }
        default { $level = 'other'; $cur = @{} }
      }
      continue
    }
    if ($cur -ne $null) { $cur[$t.Groups[2].Value] = $t.Groups[3].Value.Trim() }
  }
  if ($cur -and $level -eq 'region') { [void]$regions.Add($cur) }
  return , $regions
}

function Num($r, $k, $d) { if ($r.ContainsKey($k)) { return [double]$r[$k] } else { return $d } }

$done = @{}
function Convert-Region($r, $base, $isRelease) {
  if (-not $r.ContainsKey('sample')) { return $null }
  if ($r.ContainsKey('locc64') -and [int]$r['locc64'] -gt 0) { return $null }      # pedal-down resonance layers
  $trig = if ($r.ContainsKey('trigger')) { $r['trigger'] } else { 'attack' }
  if ($isRelease -ne ($trig -eq 'release')) { return $null }
  $lo = if ($r.ContainsKey('key')) { Key $r['key'] } elseif ($r.ContainsKey('lokey')) { Key $r['lokey'] } else { 0 }
  $hi = if ($r.ContainsKey('key')) { Key $r['key'] } elseif ($r.ContainsKey('hikey')) { Key $r['hikey'] } else { 127 }
  $root = if ($r.ContainsKey('pitch_keycenter')) { Key $r['pitch_keycenter'] } elseif ($r.ContainsKey('key')) { Key $r['key'] } else { $lo }
  if ($hi -lt $KeyMin -or $lo -gt $KeyMax) { return $null }
  $vl = [int](Num $r 'lovel' 1); $vh = [int](Num $r 'hivel' 127)
  if ($vh -lt $SkipVelBelow) { return $null }
  $rel = $r['sample'] -replace '\\', '/'
  $src = if ($SampleRoot) { Join-Path $SampleRoot $rel } else { Join-Path (Join-Path $base $r['__path']) $rel }
  if (-not (Test-Path -LiteralPath $src)) { Write-Warning "missing $src"; return $null }
  $file = (([IO.Path]::GetFileNameWithoutExtension($rel)) -replace '[^\w\-]+', '_') + '.flac'
  if (-not $done.ContainsKey($file)) {
    $dst = Join-Path $out $file
    $max = if ($isRelease) { 2 } else { $MaxSeconds }
    if ($TaperByPitch -and -not $isRelease) { $max = if ($root -lt 48) { $MaxSeconds } elseif ($root -lt 72) { $MaxSeconds * 0.7 } else { $MaxSeconds * 0.45 } }
    $fadeAt = [Math]::Max(0, $max - 0.35)
    $af = "areverse,silenceremove=start_periods=1:start_threshold=-72dB:start_silence=0.05,areverse,atrim=0:$max,afade=t=out:st=${fadeAt}:d=0.35"
    $args = @('-v', 'error', '-y', '-i', $src, '-af', $af, '-ar', '44100', '-sample_fmt', 's16', '-compression_level', '8')
    if ($Mono) { $args += @('-ac', '1') }
    $args += $dst
    & $Ffmpeg @args
    if ($LASTEXITCODE -ne 0) { throw "ffmpeg failed on $src" }
    $done[$file] = $true
  }
  $vol = (Num $r 'volume' 0) + (Num $r 'group_volume' 0)
  $z = [ordered]@{ f = $file; root = $root; lo = $lo; hi = $hi; vl = $vl; vh = $vh }
  $rr = Num $r 'lorand' 0; if ($rr -gt 0) { $z.rr = [Math]::Round($rr, 3) }
  if ($vol -ne 0) { $z.amp = [Math]::Round([Math]::Pow(10, $vol / 20), 4) }
  $tune = Num $r 'tune' 0; if ($tune -ne 0) { $z.tune = $tune }
  if ($r.ContainsKey('cutoff')) { $z.cut = [double]$r['cutoff'] }
  if ($r.ContainsKey('ampeg_release')) { $z.rel = [double]$r['ampeg_release'] }
  return $z
}

$base = Split-Path (Resolve-Path $Sfz)
$zones = @(foreach ($r in (Parse-Sfz $Sfz)) { $z = Convert-Region $r $base $false; if ($z) { $z } })
$releases = @()
$relSrc = if ($Release) { $Release } else { $Sfz }
$relBase = Split-Path (Resolve-Path $relSrc)
$releases = @(foreach ($r in (Parse-Sfz $relSrc)) { $z = Convert-Region $r $relBase $true; if ($z) { $z } })

$meta = [ordered]@{ name = $Name; zones = $zones; releases = $releases }
$json = $meta | ConvertTo-Json -Depth 5 -Compress
[IO.File]::WriteAllText((Join-Path $out 'zones.json'), $json)
$size = (Get-ChildItem $out -Filter *.flac | Measure-Object Length -Sum).Sum / 1MB
"{0}: {1} notes, {2} release sounds, {3} files, {4:N1} MB" -f $Name, $zones.Count, $releases.Count, $done.Count, $size
