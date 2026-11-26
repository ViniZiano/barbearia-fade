# Teste do fluxo completo pelo SITE (http://127.0.0.1:3000), que repassa para a API Java.
# Uso:  .\teste-fluxo.ps1 -Email "seu@email.com" -Senha "sua-senha"
# Pré-requisitos: API rodando, site rodando (npm run dev) e pelo menos 1 serviço cadastrado.
# Cria 1 cliente e 1 reserva de TESTE, que fica no banco (apague depois se quiser).
param(
    [Parameter(Mandatory = $true)][string]$Email,
    [Parameter(Mandatory = $true)][string]$Senha,
    [string]$Base = "http://127.0.0.1:3000"
)

$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$session = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$headers = @{ "Origin" = $Base }
$falhas = 0
$sufixo = (Get-Date).ToString("yyyyMMddHHmmss")

function Passo($nome, [scriptblock]$bloco) {
    try {
        $resultado = & $bloco
        Write-Host ("[OK]     " + $nome) -ForegroundColor Green
        return $resultado
    } catch {
        $script:falhas++
        $detalhe = $_.ErrorDetails.Message
        if (-not $detalhe) { $detalhe = $_.Exception.Message }
        Write-Host ("[FALHOU] " + $nome + " -> " + $detalhe) -ForegroundColor Red
        return $null
    }
}

function Api($metodo, $caminho, $corpo) {
    $params = @{
        Uri = "$Base$caminho"; Method = $metodo; WebSession = $session
        Headers = $headers; ContentType = "application/json"
    }
    if ($null -ne $corpo) { $params.Body = ($corpo | ConvertTo-Json -Depth 10 -Compress) }
    return Invoke-RestMethod @params
}

# 1. Dados públicos (serviços e profissional)
$publico = Passo "1. Dados públicos (/api/public)" {
    $p = Api "GET" "/api/public" $null
    if ($p.demo) { throw "demo=true: o site NÃO está usando a API Java (confira o .env.local e reinicie o npm run dev)." }
    if (-not $p.services -or $p.services.Count -eq 0) { throw "Nenhum serviço cadastrado. Cadastre um no painel antes." }
    $p
}
if (-not $publico) { Write-Host "Interrompido." -ForegroundColor Red; exit 1 }
$servico = $publico.services | Where-Object { $_.active } | Select-Object -First 1
$profissional = $publico.professionals[0].id
Write-Host ("         serviço: " + $servico.name + " | profissional: " + $profissional)

# 2. Horário livre nos próximos dias
$horario = Passo "2. Horário livre (/api/slots)" {
    $achado = $null
    for ($d = 1; $d -le 14 -and -not $achado; $d++) {
        $data = (Get-Date).AddDays($d).ToString("yyyy-MM-dd")
        $r = Api "GET" "/api/slots?date=$data&services=$($servico.id)&professional=$profissional" $null
        if ($r.slots -and $r.slots.Count -gt 0) { $achado = $r.slots[0] }
    }
    if (-not $achado) { throw "Nenhum horário livre nos próximos 14 dias (confira o expediente e os dias fechados)." }
    $achado
}
if (-not $horario) { Write-Host "Interrompido." -ForegroundColor Red; exit 1 }
Write-Host ("         horário: " + $horario)

# 3. Reserva pública
$reserva = Passo "3. Reserva pública (/api/book)" {
    Api "POST" "/api/book" @{
        name = "Teste Fluxo $sufixo"; phone = "8199" + $sufixo.Substring(7, 7); email = ""
        communication = $true; serviceIds = @($servico.id); professionalId = $profissional
        start = $horario; key = "teste-fluxo-$sufixo-0001"; source = "public"
    }
}
if (-not $reserva) { Write-Host "Interrompido." -ForegroundColor Red; exit 1 }
Write-Host ("         id: " + $reserva.id + " | status: " + $reserva.status + " | total: " + $reserva.total)

# 4. Repetir a mesma reserva não pode duplicar
Passo "4. Mesma reserva repetida devolve o mesmo id" {
    $de_novo = Api "POST" "/api/book" @{
        name = "Teste Fluxo $sufixo"; phone = "8199" + $sufixo.Substring(7, 7); email = ""
        communication = $true; serviceIds = @($servico.id); professionalId = $profissional
        start = $horario; key = "teste-fluxo-$sufixo-0001"; source = "public"
    }
    if ($de_novo.id -ne $reserva.id) { throw "Criou uma segunda reserva: $($de_novo.id)" }
} | Out-Null

# 5. Link do cliente
Passo "5. Reserva pelo link do cliente (/api/reservation)" {
    $r = Api "GET" "/api/reservation?token=$($reserva.token)" $null
    if (-not $r) { throw "Sem resposta" }
} | Out-Null

# 6. Login do administrador
$login = Passo "6. Login do administrador (/api/login)" {
    Api "POST" "/api/login" @{ email = $Email; password = $Senha }
}
if (-not $login) { Write-Host "Sem login não dá para continuar (confira e-mail, senha e o APP_URL da API)." -ForegroundColor Red; exit 1 }

Passo "7. Sessão do painel (/api/me)" {
    $me = Api "GET" "/api/me" $null
    if (-not $me.user) { throw "Sessão não reconhecida" }
} | Out-Null

function Acao($titulo, $nomeAcao, $dados) {
    # Variáveis com nomes próprios: um bloco de script enxerga as variáveis de quem o chamou,
    # então não pode reutilizar nomes de parâmetros de Passo.
    $corpoAcao = @{ action = $nomeAcao; payload = $dados }
    Passo $titulo { Api "POST" "/api/action" $corpoAcao } | Out-Null
}

# 8-11. Ciclo do atendimento
Acao "8. Confirmar atendimento" "appointment.confirm" @{ id = $reserva.id }
Acao "9. Registrar pagamento (PIX, valor total)" "payment" @{
    id = $reserva.id; amount = $reserva.total; method = "pix"; key = "pagamento-fluxo-$sufixo-0001" }
Acao "10. Iniciar atendimento" "appointment.start" @{ id = $reserva.id }
Acao "11. Concluir atendimento" "appointment.complete" @{ id = $reserva.id }

# 12-14. Conferências
Passo "12. Painel (/api/snapshot) mostra o atendimento concluído" {
    $s = Api "GET" "/api/snapshot" $null
    $a = $s.appointments | Where-Object { $_.id -eq $reserva.id }
    if (-not $a) { throw "Atendimento não encontrado no painel" }
    if ($a.status -ne "completed") { throw "Status esperado completed, veio $($a.status)" }
    if ($a.paid -ne $reserva.total) { throw "Pago esperado $($reserva.total), veio $($a.paid)" }
} | Out-Null

Passo "13. Cliente na lista (/api/customers)" {
    $c = Api "GET" "/api/customers" $null
    if (-not ($c.customers | Where-Object { $_.name -eq "Teste Fluxo $sufixo" })) { throw "Cliente não encontrado" }
} | Out-Null

Passo "14. Relatório do mês (/api/reports/summary)" {
    $de = (Get-Date -Day 1).ToString("yyyy-MM-dd")
    $ate = (Get-Date -Day 1).AddMonths(1).AddDays(-1).ToString("yyyy-MM-dd")
    $r = Api "GET" "/api/reports/summary?from=$de&to=$ate" $null
    if ($r.totals.received -lt $reserva.total) { throw "Faturamento menor que o pagamento de teste" }
} | Out-Null

Passo "15. QR Code (/api/share/qr.png)" {
    $arquivo = Join-Path $env:TEMP "qr-teste.png"
    Invoke-WebRequest -Uri "$Base/api/share/qr.png" -OutFile $arquivo -WebSession $session -Headers $headers
    if ((Get-Item $arquivo).Length -lt 100) { throw "QR muito pequeno" }
} | Out-Null

Write-Host ""
if ($falhas -eq 0) { Write-Host "TUDO OK: fluxo completo funcionando pelo site." -ForegroundColor Green }
else { Write-Host "$falhas etapa(s) falharam. Cole a saída aqui para eu corrigir." -ForegroundColor Red }
