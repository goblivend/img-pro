#include <sycl/sycl.hpp>
#include <iostream>
#include <fstream>
#include <cstdlib>
#include <vector>

// Include stb_image_write to write PNGs directly (single-file public-domain)
#define STB_IMAGE_WRITE_IMPLEMENTATION
#include "tools/stb_image_write.h"

int main() {
    constexpr int width = 800;
    constexpr int height = 600;
    constexpr int max_iter = 1000;
    std::vector<int> image(width * height);

    try {
        // Select GPU explicitly
        sycl::queue q(sycl::gpu_selector_v);

        std::cout << "Running on: "
                  << q.get_device().get_info<sycl::info::device::name>()
                  << std::endl;

        {
            sycl::buffer<int, 2> buf(image.data(), sycl::range<2>(height, width));

            q.submit([&](sycl::handler &h) {
                auto acc = buf.get_access<sycl::access::mode::write>(h);

                h.parallel_for(sycl::range<2>(height, width), [=](sycl::id<2> idx) {
                    int i = idx[0];
                    int j = idx[1];
                    float x0 = (j - width/2.0f) * 3.0f / width;
                    float y0 = (i - height/2.0f) * 2.0f / height;
                    float x = 0.0f;
                    float y = 0.0f;
                    int iter = 0;
                    while (x*x + y*y <= 4.0f && iter < max_iter) {
                        float xtemp = x*x - y*y + x0;
                        y = 2*x*y + y0;
                        x = xtemp;
                        iter++;
                    }
                    acc[i][j] = iter;
                });
            });
        }

        // Write PNG directly using stb_image_write (no persistent PPM).
        std::vector<unsigned char> rgb;
        rgb.resize(width * height * 3);
        for (int i = 0; i < height; ++i) {
            for (int j = 0; j < width; ++j) {
                int val = image[i*width + j];
                unsigned char c = static_cast<unsigned char>((val * 255) / max_iter);
                size_t idx = (static_cast<size_t>(i) * width + j) * 3;
                rgb[idx + 0] = c;
                rgb[idx + 1] = c;
                rgb[idx + 2] = c;
            }
        }

        if (stbi_write_png("mandelbrot.png", width, height, 3, rgb.data(), width * 3)) {
            std::cout << "Image saved as mandelbrot.png\n";
        } else {
            std::cerr << "Failed to write mandelbrot.png\n";
        }
    }
    catch (sycl::exception const &e) {
        std::cerr << "SYCL exception: " << e.what() << std::endl;
    }
}
