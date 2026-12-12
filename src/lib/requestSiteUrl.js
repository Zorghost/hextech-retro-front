import { headers } from "next/headers";
import { getSiteUrl } from "@/lib/siteUrl";

async function buildUrlFromHeaders() {
  const headerList = await headers();
  const forwardedHost = headerList.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = forwardedHost || headerList.get("host");

  if (!host) {
    return null;
  }

  const proto = headerList.get("x-forwarded-proto")?.split(",")[0]?.trim() || "https";

  return `${proto}://${host}`;
}

function buildHostFromUrl(siteUrl) {
  try {
    return new URL(siteUrl).hostname;
  } catch {
    return null;
  }
}

export async function getRequestSiteUrl() {
  return (await buildUrlFromHeaders()) || getSiteUrl();
}

export async function getRequestHost() {
  const siteUrl = await getRequestSiteUrl();
  return buildHostFromUrl(siteUrl);
}