# package.ps1 – zips the API code (without node_modules, .env, tests or generated files) and uploads it to the
# private deploy bucket. Run in PowerShell from the clinicfinder-api folder:
#   .\deploy\package.ps1 -Bucket clinicfinder-deploy-123456789012
# Then on the server (Session Manager):  sudo /opt/clinicfinder/deploy/release.sh s3://<bucket>/clinicfinder-api.zip
param(
  [Parameter(Mandatory = $true)][string]$Bucket,
  [string]$Profile = "clinicfinder"
)
$ErrorActionPreference = "Stop"
$zip = Join-Path $env:TEMP "clinicfinder-api.zip"
$staging = Join-Path $env:TEMP "clinicfinder-api-release"
if (Test-Path $zip) { Remove-Item $zip }
if (Test-Path $staging) { Remove-Item $staging -Recurse -Force }
New-Item -ItemType Directory $staging | Out-Null

# Only what the server needs. Never .env (secrets come from SSM Parameter Store) or node_modules.
$include = @("package.json", "package-lock.json", "prisma.config.ts", "src", "prisma", "scripts", "assets", "docs", "deploy")
foreach ($item in $include) {
  if (Test-Path $item) { Copy-Item $item -Destination $staging -Recurse }
}
$generated = Join-Path $staging "src\generated"
if (Test-Path $generated) { Remove-Item $generated -Recurse -Force }
Get-ChildItem $staging -Recurse -Force -Filter ".env*" | Where-Object { $_.Name -ne ".env.example" } | Remove-Item -Force

# tar.exe (built into Windows 10/11) writes a standard zip with "/" in paths, which Linux unzips correctly
tar.exe -a -c -f $zip -C $staging .
if ($LASTEXITCODE -ne 0) { throw "Zip failed" }
aws s3 cp $zip "s3://$Bucket/clinicfinder-api.zip" --profile $Profile
if ($LASTEXITCODE -ne 0) { throw "Upload failed" }
Remove-Item $staging -Recurse -Force
Write-Host "Uploaded s3://$Bucket/clinicfinder-api.zip"
Write-Host "On the server:  sudo /opt/clinicfinder/deploy/release.sh s3://$Bucket/clinicfinder-api.zip"
