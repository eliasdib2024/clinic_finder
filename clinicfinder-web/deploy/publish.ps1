# publish.ps1 – builds the website and uploads it to the S3 bucket behind CloudFront.
# Run in PowerShell from the clinicfinder-web folder (AWS CLI installed and signed in, see AWS-DEPLOYMENT.md):
#   .\deploy\publish.ps1 -Bucket clinicfinder-web-123456789012 -DistributionId E1ABCDEF23GHIJ
param(
  [Parameter(Mandatory = $true)][string]$Bucket,
  [Parameter(Mandatory = $true)][string]$DistributionId,
  [string]$Profile = "clinicfinder"
)
$ErrorActionPreference = "Stop"

Write-Host "== Build (uses .env.production: VITE_API_URL=/api/v1)"
npm run build
if ($LASTEXITCODE -ne 0) { throw "Build failed" }

Write-Host "== Upload files with hashed names (assets/...): cached for a year, they never change"
aws s3 sync dist "s3://$Bucket" --profile $Profile --delete --exclude "index.html" `
  --cache-control "public, max-age=31536000, immutable"
if ($LASTEXITCODE -ne 0) { throw "Upload failed" }

Write-Host "== Upload index.html: always checked again, so a new version shows at once"
aws s3 cp dist/index.html "s3://$Bucket/index.html" --profile $Profile `
  --cache-control "no-cache" --content-type "text/html; charset=utf-8"
if ($LASTEXITCODE -ne 0) { throw "Upload failed" }

Write-Host "== Tell CloudFront to drop its copy of index.html"
aws cloudfront create-invalidation --distribution-id $DistributionId --paths "/index.html" "/" --profile $Profile | Out-Null
Write-Host "Done. The new version is live within a minute."
