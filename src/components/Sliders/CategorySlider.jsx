"use client";

import { Swiper, SwiperSlide } from "swiper/react";
import { Navigation, Scrollbar, A11y } from "swiper/modules";
import "swiper/css";
import "swiper/css/navigation";
import "swiper/css/pagination";
import { ChevronRightIcon } from "@heroicons/react/24/outline";
import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { getCategoryImageUrl } from "@/lib/assetUrls";

const isProxyImageSource = (process.env.NEXT_PUBLIC_IMAGE_SOURCE ?? "").toLowerCase() === "proxy";
const isRemoteCategoryImageSource = Boolean(process.env.NEXT_PUBLIC_CATEGORY_IMAGE_BASE_URL);
const maxCategoryImageRetries = 5;

function CategoryImage({ item }) {
  const [imageSrc, setImageSrc] = useState(getCategoryImageUrl(item.image));
  const [retryCount, setRetryCount] = useState(0);

  const handleImageError = () => {
    if (retryCount < maxCategoryImageRetries) {
      const nextRetry = retryCount + 1;
      const retryUrl = new URL(getCategoryImageUrl(item.image), window.location.origin);
      retryUrl.searchParams.set("retry", String(nextRetry));
      retryUrl.searchParams.set("ts", String(Date.now()));
      setRetryCount(nextRetry);
      setImageSrc(retryUrl.toString());
      return;
    }

    setImageSrc("/category/placeholder.jpg");
  };

  return (
    <Image
      src={imageSrc}
      fill
      alt={item.title}
      sizes="(max-width: 640px) 33vw, (max-width: 768px) 25vw, 16vw"
      unoptimized={isProxyImageSource || !isRemoteCategoryImageSource}
      onError={handleImageError}
      className="object-cover transition-transform duration-300 group-hover:scale-105"
    />
  );
}

export default function CategorySlider({ categories }) {
  if (!Array.isArray(categories) || categories.length === 0) return null;

  const breakpoints = {
    320: {
      slidesPerView: 3,
    },
    640: {
      slidesPerView: 4,
    },
    768: {
      slidesPerView: 6,
    },
  };

  return (
    <div className="mb-6">
      <div className="flex justify-between gap-4">
        <h2 className="font-display mb-4 items-center">Categories</h2>
        <Link
          href="/category"
          className="text-sm font-medium hover:underline underline-offset-4"
        >
          View All{" "}
          <ChevronRightIcon className="h-4 w-4 inline-block text-accent-light" />
        </Link>
      </div>

      <Swiper
        modules={[Navigation, Scrollbar, A11y]}
        spaceBetween={20}
        slidesPerView={6}
        breakpoints={breakpoints}
        navigation
        scrollbar={{ draggable: true }}
        aria-label="Game categories"
        style={{
          "--swiper-pagination-color": "#FFBA08",
          "--swiper-pagination-bullet-incactive-color": "#999999",
          "--swiper-pagination-bullet-incactive-opacity": "1",
          "--swiper-pagination-bullet-size": "0.6em",
          "--swiper-pagination-bullet-horizontal-gap": "6px",
          "--swiper-theme-color": "#FFF",
          "--swiper-navigation-size": "24px",
          "--swiper-navigation-sides-offset": "30px",
        }}
      >
        {categories.map((item) => (
          <SwiperSlide key={item?.id ?? item?.slug} className="group">
            {/* The slider clips anything outside a slide, so the focus ring is drawn on the
                image (inside the slide) instead of as an outline around the link. */}
            <Link href={`/category/${item.slug}`} className="group block focus-visible:outline-none">
              <div className="relative mb-2 aspect-square overflow-hidden rounded-lg border border-accent-secondary bg-main group-focus-visible:border-accent-light">
                <CategoryImage item={item} />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 rounded-lg ring-inset ring-accent-light group-focus-visible:ring-4"
                />
              </div>
              <h3 className="font-medium leading-snug">{item.title}</h3>
            </Link>
          </SwiperSlide>
        ))}
      </Swiper>
    </div>
  );
}
