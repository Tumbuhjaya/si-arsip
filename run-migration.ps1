# Find MySQL in Laragon
$mysqlPaths = @(
    "C:\laragon\bin\mysql\mysql-8.0\x64\bin\mysql.exe",
    "C:\laragon\bin\mysql\mysql-5.7\x64\bin\mysql.exe",
    "C:\laragon\mysql\bin\mysql.exe"
)

$mysqlPath = $null
foreach ($path in $mysqlPaths) {
    if (Test-Path $path) {
        $mysqlPath = $path
        break
    }
}

if ($mysqlPath) {
    Write-Host "Found MySQL at: $mysqlPath"
    $migrationSql = Get-Content "C:\laragon\www\siarsip\migrations\add_sumber_dana_to_pekerjaan.sql" -Raw
    & $mysqlPath -u root siarsip -e $migrationSql
} else {
    Write-Host "MySQL not found in Laragon default paths" -ForegroundColor Red
}
