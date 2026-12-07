# Starts the portable PostgreSQL 18 used for local development.
$pg = "C:\Users\PC\tools\pgsql\bin"
$data = "C:\Users\PC\tools\pgdata"
& "$pg\pg_isready.exe" -h localhost -p 5432 | Out-Null
if ($LASTEXITCODE -eq 0) { Write-Output "PostgreSQL уже запущен (localhost:5432)"; exit 0 }
& "$pg\pg_ctl.exe" -D $data -l "C:\Users\PC\tools\pgdata.log" -o "-p 5432 -c listen_addresses=localhost" start
