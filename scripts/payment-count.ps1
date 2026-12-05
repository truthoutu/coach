param($ConnectionString)

$ConnectionString = "postgresql://neondb_owner:npg_qo9cjfQd6WNK@ep-lucky-mud-axl9h4sa.c-4.us-east-2.aws.neon.tech/neondb?sslmode=require"

$sql1 = "SELECT count(*) FROM `Order`;"
$sql2 = "SELECT count(*) FROM `Order` WHERE `paymentMethod` IS NULL;"
$sql3 = "SELECT `paymentMethod`, count(*) FROM `Order` GROUP BY 1 ORDER BY 2 DESC;"

$exe = "$env:ProgramFiles\PostgreSQL\15\bin\psql.exe"
if (-not (Test-Path $exe)) { $exe = "psql" }

function Invoke-PgQuery([string]$Query) {
    & $exe -h "ep-lucky-mud-axl9h4sa.c-4.us-east-2.aws.neon.tech" -U "neondb_owner" -d "neondb" -p "5432" -q -c "$Query"
}

Write-Host "=== Total orders ==="
$r1 = Invoke-PgQuery $sql1
Write-Host "Result: $r1"

Write-Host "`n=== NULL paymentMethod ==="
$r2 = Invoke-PgQuery $sql2
Write-Host "Result: $r2"

Write-Host "`n=== Distribution ==="
$r3 = Invoke-PgQuery $sql3
Write-Host "Result: $r3"
