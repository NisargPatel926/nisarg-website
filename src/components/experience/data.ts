// All experience content lives here so it can be edited without touching the visuals.

export type Provider = "Meta" | "Mistral AI" | "IBM" | "DeepSeek" | "Cerebras";

export interface ModelCard {
  family: string;
  provider: Provider;
  /** month watsonx availability was announced, "YYYY-MM" */
  month: string;
  highlights: string;
  tags: string[];
  /** a public source for the date */
  source?: string;
}

// Launch months come from IBM / partner announcements where linked; the rest are
// best-known months — adjust here if your records differ.
export const MODEL_LAUNCHES: ModelCard[] = [
  {
    family: "Llama 3.1",
    provider: "Meta",
    month: "2024-07",
    highlights: "405B, 70B and 8B, with 405B live on watsonx the day Meta released it",
    tags: ["Open weights", "128K context"],
    source: "https://www.ibm.com/think/news/meta-releases-llama-3-1-models-405b-parameter-variant",
  },
  {
    family: "Mistral Large 2",
    provider: "Mistral AI",
    month: "2024-07",
    highlights: "Mistral's flagship for multilingual reasoning and code",
    tags: ["Flagship", "Multilingual"],
    source: "https://community.ibm.com/community/user/blogs/maryam-ashoori/2024/07/25/breaking-news-mistral-large-2-is-here",
  },
  {
    family: "Llama 3.2",
    provider: "Meta",
    month: "2024-09",
    highlights: "First multimodal Llama models (11B, 90B vision) plus small 1B and 3B text models",
    tags: ["Vision", "Edge-sized"],
  },
  {
    family: "Granite 3.0",
    provider: "IBM",
    month: "2024-10",
    highlights: "IBM's Apache-2.0 enterprise models, with Guardian models for safety",
    tags: ["Apache 2.0", "Enterprise"],
  },
  {
    family: "DeepSeek-R1 distilled",
    provider: "DeepSeek",
    month: "2025-02",
    highlights: "R1 reasoning distilled into Llama 3.1 8B and Llama 3.3 70B",
    tags: ["Reasoning", "Deploy on demand"],
    source: "https://www.ibm.com/new/announcements/deepseek-r1-distilled-models-now-available-on-watsonx-ai",
  },
  {
    family: "Granite 3.2",
    provider: "IBM",
    month: "2025-02",
    highlights: "Reasoning that can be switched on or off, and vision for documents",
    tags: ["Reasoning", "Vision"],
  },
  {
    family: "Mistral Small 3.1",
    provider: "Mistral AI",
    month: "2025-03",
    highlights: "24B model with image understanding and a 128K context window",
    tags: ["Small model", "Vision"],
  },
  {
    family: "Granite 3.3",
    provider: "IBM",
    month: "2025-04",
    highlights: "Better reasoning and a speech-to-text model",
    tags: ["Reasoning", "Speech"],
  },
  {
    family: "Cerebras inference",
    provider: "Cerebras",
    month: "2025-05",
    highlights: "Partnership bringing Cerebras' high-speed inference into the watsonx ecosystem",
    tags: ["Partnership", "Fast inference"],
    source: "https://www.cerebras.ai/blog/cerebras-partners-with-ibm-to-accelerate-enterprise-ai-adoption",
  },
  {
    family: "Llama 4",
    provider: "Meta",
    month: "2025-05",
    highlights: "Maverick and Scout, Meta's first mixture-of-experts Llama models",
    tags: ["MoE", "Multimodal"],
    source: "https://www.ibm.com/new/announcements/meta-llama-4-maverick-and-llama-4-scout-now-available-in-watsonx-ai",
  },
];

/**
 * Monthly token usage on the inference API, indexed to May 2024 = 1.0.
 * Only the endpoints are real (+1,100% from May 2024 to Sep 2025 = 12×); the months
 * between are an illustrative curve. Replace with real indexed values when available.
 */
export const TOKEN_INDEX_ILLUSTRATIVE = true;
export const TOKEN_INDEX: { month: string; value: number }[] = [
  ["2024-05", 1.0], ["2024-06", 1.1], ["2024-07", 1.5], ["2024-08", 1.8], ["2024-09", 2.3],
  ["2024-10", 2.9], ["2024-11", 3.3], ["2024-12", 3.9], ["2025-01", 4.5], ["2025-02", 5.6],
  ["2025-03", 6.3], ["2025-04", 7.2], ["2025-05", 8.4], ["2025-06", 9.3], ["2025-07", 10.2],
  ["2025-08", 11.1], ["2025-09", 12.0],
].map(([month, value]) => ({ month: month as string, value: value as number }));

export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const monthLabel = (m: string) => {
  const [y, mm] = m.split("-");
  return `${MONTHS[Number(mm) - 1]} ${y}`;
};

export const IBM_BOB_PACKAGES = [
  { name: "SAP ABAP", status: "Incubating", note: "The package I'm building now" },
  { name: "Java modernization", status: "Strategy" },
  { name: "IBM i", status: "Strategy" },
  { name: "IBM Z", status: "Strategy" },
  { name: "DevSecOps", status: "Strategy" },
];

export const GOVERNANCE_SOURCES = ["Azure AI Foundry", "AWS Bedrock", "Langfuse", "Arize"];

export const PRESS = [
  {
    outlet: "NYU Stern",
    date: "May 10, 2019",
    title: "Winners Announced in NYU Stern’s $300K Entrepreneurs Challenge",
    excerpt:
      "SeaStraws took $50,000 of the $75,000 Social Venture Prize, with Nisarg named among its founders.",
    url: "https://www.stern.nyu.edu/experience-stern/news-events/nyu-300k-entrepreneurs-challenge-finals-awards-ceremony-2019",
  },
  {
    outlet: "NYU Entrepreneurship",
    date: "Aug 14, 2019",
    title: "SeaStraws is creating a greener world",
    excerpt: "Profile of how the team built a sustainable alternative to single-use plastic straws.",
    url: "https://entrepreneur.nyu.edu/blog/2019/08/14/seastraws-creating-greener-world/",
  },
  {
    outlet: "NYU Stern Center for Sustainable Business",
    date: "2019",
    title: "SeaStraws in Conversation with NYU President Andy Hamilton",
    excerpt: "The founding team in conversation with NYU's president about building a sustainable business.",
    url: "https://www.stern.nyu.edu/experience-stern/about/departments-centers-initiatives/centers-of-research/center-sustainable-business/news-events/blog/seastraws-conversation-with-nyu-president-andy-hamilton",
  },
  {
    outlet: "NYU Sustainablog",
    date: "Jul 19, 2018",
    title: "How a group of NYU students is saving the ocean one straw at a time",
    excerpt: "Written ahead of New York City's single-use plastic straw ban.",
    url: "https://wp.nyu.edu/sustainability-nyusustainablog/2018/07/19/how-a-group-of-nyu-students-is-saving-the-ocean-one-straw-at-a-time/",
  },
];
