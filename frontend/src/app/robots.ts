import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const disallowPrivate = [
    "/dashboard",
    "/portal",
    "/review",
    "/reports",
    "/settings",
    "/clients",
    "/campaigns",
    "/campaign-plans",
    "/deliverables",
    "/calendar",
    "/engagement",
    "/tasks",
    "/discussion",
    "/cortex",
    "/billing",
    "/team",
    "/workspace",
    "/approvals",
    "/social",
  ];

  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/signup", "/login", "/privacy", "/terms", "/llms.txt"],
        disallow: disallowPrivate,
      },
      {
        userAgent: [
          "GPTBot",
          "OAI-SearchBot",
          "ChatGPT-User",
          "PerplexityBot",
          "ClaudeBot",
          "anthropic-ai",
          "Google-Extended",
        ],
        allow: ["/", "/signup", "/privacy", "/terms", "/llms.txt"],
        disallow: disallowPrivate,
      },
    ],
    sitemap: "https://breiva.in/sitemap.xml",
  };
}
