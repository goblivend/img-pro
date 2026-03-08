@echo off
REM Example Windows build using Intel icpx (oneAPI)
REM Adjust the compiler path and environment as needed (run setvars.bat).

if "%ICL_ENVIRONMENT"=="" (
  echo Make sure oneAPI or DPC++ is configured (run setvars.bat)
)

icpx -fsycl mandelbrot.cpp -o mandelbrot.exe
if %ERRORLEVEL% neq 0 exit /b %ERRORLEVEL%
echo Built mandelbrot.exe
