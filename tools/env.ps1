# Dot-source this in a PowerShell window to get node, npm and psql on PATH for that window only:
#   . .\tools\env.ps1
$env:Path = "C:\Users\PC\tools\node;C:\Users\PC\tools\pgsql\bin;" + $env:Path
Write-Output "node $(node -v), psql $((psql --version) -replace 'psql \(PostgreSQL\) ','')"
