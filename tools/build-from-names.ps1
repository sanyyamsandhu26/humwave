# Builds a Humwave deep instrument from sample files whose names say what they are
# (note, loudness layer, take), for libraries that ship without a usable SFZ mapping (VSCO 2 CE,
# Virtuosity Drums, Black And Blue Basses, Meatbass...). Writes samples/<name>/zones.json.
#
#   .\tools\build-from-names.ps1 -Spec tools\instruments\violin.json -Source <library folder> -Ffmpeg <ffmpeg.exe>
#
# Spec (JSON):
# { "name": "strings-violin", "mono": false,
#   "groups": [ { "dir": "Strings/Solo Violin/Arco Vib", "art": "long", "maxSeconds": 5,
#                 "match": "regex the file name must match (optional)", "skip": "regex to leave out (optional)",
#                 "octave": 1,            # add octaves to the note in the name (VSCO names middle C as C3)
#                 "note": 38, "lo": 38, "hi": 38,   # fixed key instead of a note in the name (drums)
#                 "keyMin": 0, "keyMax": 127, "rrMax": 4, "layers": ["p","mf","f"], "gainDb": 0, "amp": 1 } ],
#   "shareWith": ["strings-cello"] }   # reuse identical files another instrument already has
# Loudness layers are read from _v1/_vl1 or dynamics words (pp..ff); takes from _rr1 or a trailing _1.
param(
  [Parameter(Mandatory)] [string] $Spec,
  [Parameter(Mandatory)] [string] $Source,
  [string] $Ffmpeg = 'ffmpeg'
)
$ErrorActionPreference = 'Stop'
$cfg = Get-Content $Spec -Raw | ConvertFrom-Json
$out = Join-Path $PSScriptRoot "..\samples\$($cfg.name)"
New-Item -ItemType Directory -Force $out | Out-Null

$PCS = @{ c = 0; d = 2; e = 4; f = 5; g = 7; a = 9; b = 11 }
$DYN = @{ ppp = 1; pp = 2; p = 3; mp = 4; mf = 5; f = 6; ff = 7; fff = 8 }
function Get-Opt($o, $k, $d) { if ($o.PSObject.Properties.Name -contains $k -and $null -ne $o.$k) { return $o.$k } else { return $d } }

function Parse-Name($file) {
  $n = [IO.Path]::GetFileNameWithoutExtension($file)
  $r = @{ note = $null; layer = 0; layerName = ''; rr = 1 }
  $m = [regex]::Match($n, '(?:^|_)([A-Ga-g])(#|b)?(-?\d)(?=_|$)')
  if ($m.Success) {
    $pc = $PCS[$m.Groups[1].Value.ToLower()]
    if ($m.Groups[2].Value -eq '#') { $pc++ } elseif ($m.Groups[2].Value -eq 'b') { $pc-- }
    $r.note = ([int]$m.Groups[3].Value + 1) * 12 + $pc
  }
  $v = [regex]::Match($n, '_v[l]?(\d+)(?=_|$)', 'IgnoreCase')
  if ($v.Success) { $r.layer = [int]$v.Groups[1].Value; $r.layerName = "v$($r.layer)" }
  else {
    $d = [regex]::Match($n, '_(ppp|pp|p|mp|mf|fff|ff|f)(?=_|$)')
    if ($d.Success) { $r.layer = $DYN[$d.Groups[1].Value]; $r.layerName = $d.Groups[1].Value }
  }
  $q = [regex]::Match($n, '_rr(\d+)', 'IgnoreCase')
  if ($q.Success) { $r.rr = [int]$q.Groups[1].Value }
  else { $t = [regex]::Match($n, '_(\d+)(?:_sum)?$', 'IgnoreCase'); if ($t.Success -and $t.Groups[1].Value.Length -le 2) { $r.rr = [int]$t.Groups[1].Value } }
  return $r
}

$zones = New-Object System.Collections.ArrayList
$releases = New-Object System.Collections.ArrayList
$converted = @{}
foreach ($g in $cfg.groups) {
  $dir = Join-Path $Source $g.dir
  $files = Get-ChildItem -LiteralPath $dir -File | Where-Object { $_.Extension -match '^\.(wav|flac)$' }
  $match = Get-Opt $g 'match' ''; $skip = Get-Opt $g 'skip' ''
  if ($match) { $files = $files | Where-Object { $_.Name -match $match } }
  if ($skip) { $files = $files | Where-Object { $_.Name -notmatch $skip } }
  $oct = [int](Get-Opt $g 'octave' 0); $rrMax = [int](Get-Opt $g 'rrMax' 99)
  $keep = Get-Opt $g 'layers' $null
  $items = @()
  foreach ($f in $files) {
    $p = Parse-Name $f.Name
    if ($null -ne (Get-Opt $g 'note' $null)) { $p.note = [int]$g.note } elseif ($null -eq $p.note) { continue } else { $p.note += 12 * $oct }
    if ($p.rr -gt $rrMax) { continue }
    if ($keep -and $p.layerName -and ($keep -notcontains $p.layerName)) { continue }
    if ($p.note -lt [int](Get-Opt $g 'keyMin' 0) -or $p.note -gt [int](Get-Opt $g 'keyMax' 127)) { continue }
    $items += [pscustomobject]@{ file = $f; note = $p.note; layer = $p.layer; rr = $p.rr }
  }
  if (-not $items.Count) { Write-Warning "no files in $($g.dir)"; continue }
  # Key ranges: each recorded note covers halfway to its neighbours.
  $roots = @($items | ForEach-Object { $_.note } | Sort-Object -Unique)
  $range = @{}
  for ($i = 0; $i -lt $roots.Count; $i++) {
    $lo = if ($i -eq 0) { [Math]::Max([int](Get-Opt $g 'keyMin' 0), $roots[0] - 3) } else { [int][Math]::Floor(($roots[$i - 1] + $roots[$i]) / 2) + 1 }
    $hi = if ($i -eq $roots.Count - 1) { [Math]::Min([int](Get-Opt $g 'keyMax' 127), $roots[$i] + 3) } else { [int][Math]::Floor(($roots[$i] + $roots[$i + 1]) / 2) }
    if ($null -ne (Get-Opt $g 'lo' $null)) { $lo = [int]$g.lo; $hi = [int]$g.hi }
    $range[$roots[$i]] = @($lo, $hi)
  }
  $max = [double](Get-Opt $g 'maxSeconds' 4)
  $gain = [double](Get-Opt $g 'gainDb' 0)
  foreach ($root in $roots) {
    $mine = @($items | Where-Object { $_.note -eq $root })
    # Loudness layers of this note, spread over velocity 1..127.
    $layers = @($mine | ForEach-Object { $_.layer } | Sort-Object -Unique)
    foreach ($it in $mine) {
      $k = [array]::IndexOf($layers, $it.layer)
      $vl = [int][Math]::Floor($k * 127 / $layers.Count) + 1
      $vh = [int][Math]::Floor(($k + 1) * 127 / $layers.Count)
      $name = ($g.dir -replace '[^\w]+', '-').Trim('-').ToLower() + '-' + (([IO.Path]::GetFileNameWithoutExtension($it.file.Name)) -replace '[^\w\-]+', '_') + '.flac'
      if (-not $converted.ContainsKey($name)) {
        $fadeAt = [Math]::Max(0, $max - 0.3)
        $af = "areverse,silenceremove=start_periods=1:start_threshold=-70dB:start_silence=0.05,areverse,silenceremove=start_periods=1:start_threshold=-60dB:start_silence=0.002,atrim=0:$max,afade=t=out:st=${fadeAt}:d=0.3"
        if ($gain -ne 0) { $af += ",volume=${gain}dB" }
        $a = @('-v', 'error', '-y', '-i', $it.file.FullName, '-af', $af, '-ar', '44100', '-sample_fmt', 's16', '-compression_level', '8')
        if ($cfg.mono) { $a += @('-ac', '1') }
        $a += (Join-Path $out $name)
        # FFmpeg reports harmless warnings on stderr (e.g. a truncated last packet); only its exit code counts.
        $prev = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
        & $Ffmpeg @a 2>$null
        $ErrorActionPreference = $prev
        if ($LASTEXITCODE -ne 0) { Write-Warning "ffmpeg failed on $($it.file.FullName), skipped"; continue }
        $converted[$name] = $true
      }
      $z = [ordered]@{ f = $name; root = $root; lo = $range[$root][0]; hi = $range[$root][1]; vl = $vl; vh = $vh; rr = $it.rr }
      if ($null -ne (Get-Opt $g 'amp' $null)) { $z.amp = [double]$g.amp }  # level of this group inside the instrument
      $art = Get-Opt $g 'art' ''
      if ($art -eq 'release') { [void]$releases.Add($z) } else { if ($art) { $z.art = $art }; [void]$zones.Add($z) }
    }
  }
}
# shareWith: folders of other instruments built from the same recordings with the same settings. Identical
# files are used from there (f = "../other/file.flac") instead of being stored twice.
$shared = @{}
foreach ($name in @($zones | ForEach-Object { $_.f } | Sort-Object -Unique)) {
  foreach ($s in @(Get-Opt $cfg 'shareWith' @())) {
    $mine = Join-Path $out $name; $theirs = Join-Path (Join-Path $out "..\$s") $name
    if ((Test-Path $mine) -and (Test-Path $theirs) -and ((Get-FileHash $mine).Hash -eq (Get-FileHash $theirs).Hash)) { $shared[$name] = "../$s/$name"; break }
  }
}
foreach ($z in $zones) { if ($shared.ContainsKey($z.f)) { $z.f = $shared[$z.f] } }
$shared.Keys | ForEach-Object { Remove-Item (Join-Path $out $_) -Confirm:$false }
$meta = [ordered]@{ name = $cfg.name; zones = @($zones); releases = @($releases) }
[IO.File]::WriteAllText((Join-Path $out 'zones.json'), ($meta | ConvertTo-Json -Depth 5 -Compress))
$size = (Get-ChildItem $out -Filter *.flac | Measure-Object Length -Sum).Sum / 1MB
"{0}: {1} notes, {2} release sounds, {3:N1} MB" -f $cfg.name, $zones.Count, $releases.Count, $size
