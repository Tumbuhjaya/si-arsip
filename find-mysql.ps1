# Find MySQL executable in Laragon and system
Write-Host "Searching for MySQL executable..." -ForegroundColor Cyan

$mysqlPaths = @(
    "C:\laragon\bin\mysql\mysql-8.0.*\bin\mysql.exe",
    "C:\laragon\bin\mysql\mysql-5.7.*\bin\mysql.exe",
    "C:\laragon\mysql\bin\mysql.exe",
    "$env:ProgramFiles\MySQL\MySQL Server 8.0\bin\mysql.exe",
    "$env:ProgramFiles\MySQL\MySQL Server 5.7\bin\mysql.exe",
    "/usr/local/mysql/bin/mysql",
    "/usr/local/bin/mysql"
)

foreach ($pathPattern in $mysqlPaths) {
    $foundPaths = Get-ChildItem -Path "C:\laragon" -Recurse -Filter "mysql.exe" -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($foundPaths) {
        Write-Host "Found MySQL: $($foundPaths.FullName)" -ForegroundColor Green
        break
    }
}

# Try Laragon bin directory
$laragonBin = "C:\laragon\bin"
if (Test-Path $laragonBin) {
    Write-Host "`nChecking Laragon bin directories..." -ForegroundColor Cyan
    $mysqlDirs = Get-ChildItem -Path $laragonBin -Filter "mysql*" -Directory -ErrorAction SilentlyContinue
    foreach ($dir in $mysqlDirs) {
        $mysqlExe = Join-Path $dir.FullName "bin\mysql.exe"
        if (Test-Path $mysqlExe) {
            Write-Host "Found MySQL at: $mysqlExe" -ForegroundColor Green
            Write-Host "`nYou can run: `$('$mysqlExe' -u root db_arsip -e 'SHOW TABLES;')" -ForegroundColor Yellow

            # Try to execute the migration
            Write-Host "`nAttempting to run migration..." -ForegroundColor Cyan
            & $mysqlExe -u root db_arsip -e "SHOW TABLES;" 2>&1
        }
    }
}

if (-not $mysqlExe) {
    Write-Host "`nMySQL not found in standard locations. Please provide the path manually." -ForegroundColor Red
    Write-Host "Or use phpMyAdmin: http://localhost/phpmyadmin" -ForegroundColor Yellow
}