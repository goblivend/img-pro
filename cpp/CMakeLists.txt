cmake_minimum_required(VERSION 3.16)
project(mandelbrot LANGUAGES C CXX)

# This is a minimal CMake example. Building SYCL projects requires a SYCL-aware
# compiler (e.g. Intel DPC++/oneAPI `icpx`). This file documents how to build
# but may need customization for your toolchain.

add_executable(mandelbrot mandelbrot.cpp)

# If you're using a SYCL-capable compiler that provides a CMake toolchain,
# configure the compiler and flags outside this file or set CMAKE_CXX_COMPILER.

message(STATUS "Note: Configure this project with your SYCL compiler/toolchain.")
