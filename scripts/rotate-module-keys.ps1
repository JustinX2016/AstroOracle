[CmdletBinding()]
param(
    [ValidateSet("por", "vrf", "functions")]
    [string]$Module = "por",
    [int]$Count = 3,
    [string]$EnvOut = ""
)

$ErrorActionPreference = "Stop"
if ($Count -lt 1 -or $Count -gt 9) {
    throw "Count must be between 1 and 9"
}

$envVarName = switch ($Module) {
    "por"       { "ASTRO_POR_SIGNER_SEEDS_HEX" }
    "vrf"       { "ASTRO_VRF_SIGNER_SEEDS_HEX" }
    "functions" { "ASTRO_FUNCTIONS_SIGNER_SEEDS_HEX" }
}

$js = @'
const crypto = require("node:crypto");
const count = Number(process.argv[1]);
const pkcs8Prefix = Buffer.from("302e020100300506032b657004220420", "hex");
const results = [];
for (let i = 0; i < count; i++) {
  const seed = crypto.randomBytes(32);
  const priv = crypto.createPrivateKey({ key: Buffer.concat([pkcs8Prefix, seed]), format: "der", type: "pkcs8" });
  const pubDer = crypto.createPublicKey(priv).export({ format: "der", type: "spki" });
  const pubHex = Buffer.from(pubDer).subarray(-32).toString("hex").toLowerCase();
  results.push({ index: i + 1, seedHex: seed.toString("hex"), pubKeyHex: pubHex });
}
console.log(JSON.stringify(results));
'@

$rawJson = & node -e $js $Count
if ($LASTEXITCODE -ne 0) {
    throw "Failed to derive Ed25519 keypairs via node"
}
$items = $rawJson | ConvertFrom-Json
$seedsJoined = ($items | ForEach-Object { $_.seedHex }) -join ","

Write-Host ""
Write-Host ("=== Isolated Ed25519 Key Rotation Bundle ($Module) ===") -ForegroundColor Cyan
foreach ($item in $items) {
    Write-Host ("  Signer #{0}: pub_key_hex={1}" -f $item.index, $item.pubKeyHex)
}

Write-Host ""
if ($Module -eq "por") {
    Write-Host "IMPORTANT: r/astrooracle/por verifies attestations against oracle.ListSigners() (legacy v1)," -ForegroundColor Yellow
    Write-Host "while synthetic demo mode can run with isolated seeds without touching oracle_v2." -ForegroundColor Yellow
} else {
    Write-Host "IMPORTANT: r/astrooracle/$Module verifies attestations directly against oracle_v2.ListSigners()." -ForegroundColor Yellow
    Write-Host "Do NOT enable $envVarName in production until each pub_key_hex above is added via oracle_v2.AddSigner" -ForegroundColor Yellow
    Write-Host "or rotated alongside the active 3-of-5 / 5-of-9 committee." -ForegroundColor Yellow
}

if (-not [string]::IsNullOrWhiteSpace($EnvOut)) {
    $line = "$envVarName=$seedsJoined`n"
    [System.IO.File]::WriteAllText($EnvOut, $line, [System.Text.UTF8Encoding]::new($false))
    Write-Host ("Wrote secret seed bundle cleanly to file: " + $EnvOut + " (never commit this file!)") -ForegroundColor Green
} else {
    Write-Host ""
    Write-Host ("# Export in a secure root-only shell (or re-run with -EnvOut <path> to avoid printing):") -ForegroundColor DarkGray
    Write-Host ("$envVarName=$seedsJoined")
}
