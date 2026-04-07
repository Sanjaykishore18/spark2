# AI Resume Analyzer - Startup Script
Write-Host "🚀 AI Resume Analyzer - Setup & Start" -ForegroundColor Cyan
Write-Host "======================================" -ForegroundColor Cyan

# 1. Setup Python NLP Service
Write-Host "`n📦 Installing Python dependencies..." -ForegroundColor Yellow
Set-Location "$PSScriptRoot\nlp-service"
pip install -r requirements.txt --quiet
Write-Host "📥 Downloading spaCy model..." -ForegroundColor Yellow
python -m spacy download en_core_web_sm

# 2. Setup Node Backend  
Write-Host "`n📦 Installing Node backend dependencies..." -ForegroundColor Yellow
Set-Location "$PSScriptRoot\backend"
npm install --silent

# 3. Setup React Frontend
Write-Host "`n📦 Installing React frontend dependencies..." -ForegroundColor Yellow
Set-Location "$PSScriptRoot\frontend"
npm install --silent

Write-Host "`n✅ All dependencies installed!" -ForegroundColor Green
Write-Host "`n🚀 Starting all services..." -ForegroundColor Cyan
Write-Host "   NLP Service  → http://localhost:5001" -ForegroundColor White
Write-Host "   Backend API  → http://localhost:5000" -ForegroundColor White
Write-Host "   Frontend     → http://localhost:3000" -ForegroundColor White

Set-Location "$PSScriptRoot"
