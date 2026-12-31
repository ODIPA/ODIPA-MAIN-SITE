/**
 * ODIPA Research Releases
 *
 * To publish a new release, add one entry to the top of the `releases` array
 * and redeploy. The listing page (/research-releases) and the individual
 * release page (/research-releases/<slug>) are generated from this file.
 *
 * Fields
 *   slug       Short URL piece, lowercase with hyphens.
 *   title      Headline of the release.
 *   type       'Privacy Digest' | 'Research Brief' | 'Special Investigation' | 'Annual Report'
 *   date       ISO date (YYYY-MM-DD) the release went public.
 *   author     Byline. Researchers publish under their own name.
 *   summary    One or two plain-language sentences for the listing card.
 *   sections   The release itself, in order. Each section has a heading,
 *              one or more paragraphs, and optional "read more" links to
 *              official sources.
 *   sources    Optional list of primary sources for the whole release.
 *
 * Republication note. Researchers may republish their own work elsewhere under
 * the volunteer agreement. ODIPA publishes first, so add the entry here before
 * any republication.
 */

export type ReleaseType =
  | 'Privacy Digest'
  | 'Research Brief'
  | 'Special Investigation'
  | 'Annual Report'

export interface ReleaseSection {
  heading: string
  paragraphs: string[]
  links?: { label: string; href: string }[]
}

export interface ResearchRelease {
  slug: string
  title: string
  type: ReleaseType
  date: string
  author: string
  summary: string
  sections: ReleaseSection[]
  sources?: { label: string; href: string }[]
}

export const releases: ResearchRelease[] = [
  // Add new releases at the top.
  {
    "slug": "bank-application-data-sharing",
    "title": "You Never Hit Submit, but the Bank Shared Your Information Anyway",
    "type": "Research Brief",
    "date": "2026-12-11",
    "author": "Johnyta Jyll Wanamaker",
    "summary": "Researchers found that eight U.S. banks and credit unions sent information from unfinished account applications to Reddit or X. For applicants who never opened an account, the timing of those disclosures raises a question about when federal financial privacy protections take effect.",
    "sections": [
      {
        "heading": "What Left the Application Before You Hit Submit?",
        "paragraphs": [
          "Suppose you start an online application for a savings account. You enter your name, email address, and Social Security number. When the bank asks how much you want to deposit, you decide to compare interest rates elsewhere and close the tab.",
          "You might wonder whether the bank saved your application. Would it occur to you to ask whether Reddit had already received your Social Security number?",
          "Sam Jadali and Subham Chatterjee, researchers at the cybersecurity company Melurna, examined the information their browsers transmitted as they filled out account applications at eight U.S. banks and credit unions. They submitted none of the applications.",
          "At seven institutions, their browsers sent data to Reddit. At the eighth, the data went to X. The fields varied by institution and included email addresses, phone numbers, Social Security numbers, and government identification numbers. For each field, the browser sent a hash, a string of characters that a mathematical function generates from the original entry.",
          "In one instance, the researchers entered the account and routing numbers for the account they planned to use to fund the opening deposit. Their browser sent hashes of both numbers to an advertiser. They had not even submitted the request to open the new account."
        ],
        "links": [
          {
            "label": "Melurna, Online forms can collect your data even if you never hit submit",
            "href": "https://www.melurna.com/research/psa-online-forms-can-collect-your-data-even-if-you-never-hit-submit/"
          },
          {
            "label": "Digital Trends, You haven't even submitted your bank application, but Reddit and X could already have your personal data",
            "href": "https://www.digitaltrends.com/computing/you-havent-even-submitted-your-bank-application-but-reddit-and-x-could-already-have-your-personal-data/"
          }
        ]
      },
      {
        "heading": "What Did Northwest Bank and CIT Bank Share?",
        "paragraphs": [
          "On December 3, 2026, TechCrunch identified two of the institutions. According to Jadali, Northwest Bank’s application sent Reddit information that included applicants’ Social Security and driver’s license numbers, as well as the account and routing numbers associated with the bank accounts applicants intended to use to fund their new accounts. Northwest attributed the disclosures to an eight-week marketing campaign to attract new customers. The bank said it paused the campaign after the researchers contacted it and declined to say how many people were affected.",
          "The researchers also discovered that CIT Bank transmitted applicants’ personal information to both X and Acoustic, a web analytics company. TechCrunch independently tested CIT Bank’s application. A reporter entered a fictitious Social Security number, calculated its hash, and compared it with the value the browser sent to X. The two matched."
        ],
        "links": [
          {
            "label": "TechCrunch, U.S. banks share Social Security numbers with Reddit and X",
            "href": "https://techcrunch.com/2026/12/03/us-banks-are-sharing-social-security-numbers-with-advertising-giants-reddit-and-x/"
          },
          {
            "label": "Melurna, Online forms can collect your data even if you never hit submit",
            "href": "https://www.melurna.com/research/psa-online-forms-can-collect-your-data-even-if-you-never-hit-submit/"
          }
        ]
      },
      {
        "heading": "Could an Advertiser Identify the Applicant?",
        "paragraphs": [
          "Reddit told TechCrunch that it hashes personal information so it does not store that information in a readable form. That explanation addresses how Reddit stores the information. It leaves open whether Reddit can associate the information with a particular user.",
          "Consider an applicant who uses the same email address for Reddit and for a bank application. If both services process the address the same way and apply the same hashing method, the resulting values can match. Reddit could then associate the application with an existing account without having to recover the original email address.",
          "What would Reddit learn if it already had the applicant’s email address? It could learn that the person associated with that address had started an application at a particular bank.",
          "As the Federal Trade Commission has explained, even the underlying number may be identifiable. A Social Security number has only nine digits. That limited range makes it possible to compare the hash of each possible number with the value received when a predictable hashing method is used.",
          "Melurna established what the browsers sent. Whether Reddit or X actually linked any of those transmissions to a user account remains unknown."
        ],
        "links": [
          {
            "label": "FTC, No, hashing still doesn’t make your data anonymous",
            "href": "https://www.ftc.gov/policy/advocacy-research/tech-at-ftc/2024/07/no-hashing-still-doesnt-make-your-data-anonymous"
          },
          {
            "label": "Melurna, Online forms can collect your data even if you never hit submit",
            "href": "https://www.melurna.com/research/psa-online-forms-can-collect-your-data-even-if-you-never-hit-submit/"
          },
          {
            "label": "TechCrunch, U.S. banks share Social Security numbers with Reddit and X",
            "href": "https://techcrunch.com/2026/12/03/us-banks-are-sharing-social-security-numbers-with-advertising-giants-reddit-and-x/"
          }
        ]
      },
      {
        "heading": "Does It Matter That the Applicant Never Opened an Account?",
        "paragraphs": [
          "Federal financial privacy law distinguishes between a consumer and a customer. Under Regulation P, which implements the privacy provisions of the Gramm-Leach-Bliley Act, a customer is a consumer who establishes a continuing relationship with a financial institution. A person can qualify as a consumer without ever becoming a customer.",
          "For example, a person who applies for credit for personal use qualifies as a consumer even if the bank denies the application. The regulation also recognizes that a bank provides a financial service when it evaluates information collected in connection with a request or application for a financial product.",
          "The distinction matters here. A bank that denies a credit application has received the application. A person who closes a savings account application midway through may reasonably believe the bank never received anything to evaluate.",
          "To determine whether Regulation P protects that applicant, we would want to know what the bank had done by the time the browser sent the information to the advertiser. Had the bank already begun evaluating the request to open an account? Or had the tracking code transmitted the information before the bank began that process? The network traffic alone cannot answer those questions."
        ],
        "links": [
          {
            "label": "eCFR, Regulation P, 12 C.F.R. § 1016.3, Definitions",
            "href": "https://www.ecfr.gov/current/title-12/chapter-X/part-1016/section-1016.3"
          },
          {
            "label": "eCFR, Regulation P, 12 C.F.R. § 1016.10, Limits on disclosures to nonaffiliated third parties",
            "href": "https://www.ecfr.gov/current/title-12/chapter-X/part-1016/subpart-B/section-1016.10"
          }
        ]
      },
      {
        "heading": "When Did the Applicant Have a Chance to Opt Out?",
        "paragraphs": [
          "Assume the applicant qualifies as a consumer and the information falls within Regulation P’s definition of nonpublic personal information. Unless an exception applies, the bank generally must provide the required privacy and opt-out notices, give the consumer a reasonable opportunity to opt out before disclosure to a nonaffiliated third party, and honor that choice.",
          "Suppose the bank presents its first opt-out notice on the last page of the application. If the browser sent the applicant’s information to an advertiser on the first page, even an applicant who read the entire notice and immediately opted out could not have prevented that disclosure.",
          "The service provider exception complicates the analysis. Section 1016.13 of Regulation P permits a bank to share information for certain services, including marketing on its behalf, without offering an opt-out if the bank provides the required initial notice and enters into a contract restricting how the recipient may use and disclose the information.",
          "Northwest’s explanation that it ran a marketing campaign raises a further question. What did the agreement authorize Reddit to do with the information it received? Without reviewing the agreement and the notices applicants received, we cannot conclude that the exception applied or that the bank violated Regulation P."
        ],
        "links": [
          {
            "label": "eCFR, Regulation P, 12 C.F.R. § 1016.10, Limits on disclosures to nonaffiliated third parties",
            "href": "https://www.ecfr.gov/current/title-12/chapter-X/part-1016/subpart-B/section-1016.10"
          },
          {
            "label": "eCFR, Regulation P, 12 C.F.R. § 1016.13, Service providers and joint marketing",
            "href": "https://www.ecfr.gov/current/title-12/chapter-X/part-1016/subpart-C/section-1016.13"
          },
          {
            "label": "TechCrunch, U.S. banks share Social Security numbers with Reddit and X",
            "href": "https://techcrunch.com/2026/12/03/us-banks-are-sharing-social-security-numbers-with-advertising-giants-reddit-and-x/"
          }
        ]
      },
      {
        "heading": "Why Would an Advertiser Need a Social Security Number?",
        "paragraphs": [
          "A bank has an obvious interest in knowing how many people opened accounts in response to an advertisement. Why would measuring the success of that campaign require the Social Security number of someone who never finished applying?",
          "A bank reviewing the campaign could start by comparing the information it authorized the advertiser to receive with what the application actually sent. That review should include applications abandoned at each step. Testing only completed applications would miss the very people who closed the page before they ever saw a final notice.",
          "An applicant can decide against opening an account. In the applications Melurna tested, closing the tab could do nothing to recall the information already sent.",
          "This article is for general information only and is not legal advice. Corrections are welcome at research@odipa.org."
        ],
        "links": [
          {
            "label": "Melurna, Online forms can collect your data even if you never hit submit",
            "href": "https://www.melurna.com/research/psa-online-forms-can-collect-your-data-even-if-you-never-hit-submit/"
          },
          {
            "label": "TechCrunch, U.S. banks share Social Security numbers with Reddit and X",
            "href": "https://techcrunch.com/2026/12/03/us-banks-are-sharing-social-security-numbers-with-advertising-giants-reddit-and-x/"
          }
        ]
      }
    ],
    "sources": [
      {
        "label": "Melurna, Online forms can collect your data even if you never hit submit",
        "href": "https://www.melurna.com/research/psa-online-forms-can-collect-your-data-even-if-you-never-hit-submit/"
      },
      {
        "label": "TechCrunch, U.S. banks share Social Security numbers with Reddit and X",
        "href": "https://techcrunch.com/2026/12/03/us-banks-are-sharing-social-security-numbers-with-advertising-giants-reddit-and-x/"
      },
      {
        "label": "Digital Trends, You haven't even submitted your bank application, but Reddit and X could already have your personal data",
        "href": "https://www.digitaltrends.com/computing/you-havent-even-submitted-your-bank-application-but-reddit-and-x-could-already-have-your-personal-data/"
      },
      {
        "label": "FTC, No, hashing still doesn’t make your data anonymous",
        "href": "https://www.ftc.gov/policy/advocacy-research/tech-at-ftc/2024/07/no-hashing-still-doesnt-make-your-data-anonymous"
      },
      {
        "label": "eCFR, Regulation P, 12 C.F.R. § 1016.3, Definitions",
        "href": "https://www.ecfr.gov/current/title-12/chapter-X/part-1016/section-1016.3"
      },
      {
        "label": "eCFR, Regulation P, 12 C.F.R. § 1016.10, Limits on disclosures to nonaffiliated third parties",
        "href": "https://www.ecfr.gov/current/title-12/chapter-X/part-1016/subpart-B/section-1016.10"
      },
      {
        "label": "eCFR, Regulation P, 12 C.F.R. § 1016.13, Service providers and joint marketing",
        "href": "https://www.ecfr.gov/current/title-12/chapter-X/part-1016/subpart-C/section-1016.13"
      }
    ]
  },
  {
    "slug": "ai-coding-assistants-privacy-comparison",
    "title": "Who Sees Your Code? A Privacy Comparison of AI Coding Assistants",
    "type": "Research Brief",
    "date": "2026-12-16",
    "author": "Bhavesh Sonawane",
    "summary": "AI coding assistants can read source code, credentials, and customer data, and some of it may leave your computer. This brief compares six tools on consent, retention, data minimization, third-party accountability, and access controls, and ends with a privacy checklist for developers.",
    "sections": [
      {
        "heading": "Introduction",
        "paragraphs": [
          "AI coding assistants have changed how developers work. Tools such as GitHub Copilot, Claude Code, OpenAI Codex, Grok Build, and Google Antigravity can navigate repositories, execute commands, and automate complex development tasks.",
          "These capabilities also raise privacy concerns. For example, when a developer asks an AI assistant to troubleshoot a database connection, the assistant might inspect configuration files and application logs containing database credentials, infrastructure details, or customer information. Depending on its configuration, some of this information may be transmitted to an external service.",
          "This brief looks at how AI coding assistants handle developer information through five privacy principles: informed consent, retention transparency, data minimization, third-party accountability, and least-privilege access."
        ]
      },
      {
        "heading": "1. Understanding AI coding assistants and their data practices",
        "paragraphs": [
          "AI coding assistants rely on context to give useful answers. How they gather that context depends on how they are used. A standalone chat tool that is not connected to a workspace relies on what the user types in. An assistant built into a developer environment or given access to a project folder can read the codebase for more context. Agentic assistants may also open other folders, run terminal commands, and use connected services.",
          "Depending on the assistant's configuration and permissions, the information it can access may include source code (proprietary algorithms, business logic, and unpublished software), credentials (API keys, passwords, authentication tokens, and database connection strings), personal information (customer records, employee details, names, and email addresses), operational information (application logs, internal network addresses, and infrastructure configurations), and repository information (file names, project structure, and Git history).",
          "What is collected and how it is used varies between providers. Subscription types, account settings, and contractual arrangements also affect the protections available to developers.",
          "GitHub Copilot may transmit prompts, code snippets, and surrounding development context. Individual users can opt out of training on applicable subscriptions, and Business and Enterprise interaction data is excluded from training.",
          "Claude Code may transmit prompts, accessed file contents, and terminal outputs. Training depends on the user's model-improvement preferences, and commercial use has no training by default.",
          "OpenAI Codex may transmit prompts, repository context, and command outputs. Personal ChatGPT training preferences apply to individual use, and commercial use has no training by default.",
          "Grok Build (formerly Cursor) may transmit prompts, code context, and repository information. Privacy Mode prevents code training, and organizations can enforce Privacy Mode.",
          "Google Antigravity may transmit coding context, interaction data, metadata, and feedback. Interaction data may be used for improvement, subject to settings, and separate commercial terms apply.",
          "Hermes Agent, an open-source agent, may transmit prompts, file contents, and tool outputs when it uses external models. Training depends on the selected model provider.",
          "Not every assistant transmits all of these categories, and access to a file does not necessarily mean its contents are uploaded. Coding agents that run on a developer's computer may also rely on remotely hosted AI models."
        ],
        "links": [
          {
            "label": "GitHub Copilot Trust Center, FAQ",
            "href": "https://copilot.github.trust.page/faq"
          },
          {
            "label": "Grok Build, Privacy and data",
            "href": "https://grok.com/help/security-and-privacy/privacy"
          },
          {
            "label": "Anthropic, Claude Code data usage",
            "href": "https://code.claude.com/docs/en/data-usage"
          },
          {
            "label": "OpenAI, Using Codex with your ChatGPT plan",
            "href": "https://help.openai.com/en/articles/11369540-using-codex-with-your-chatgpt-plan"
          },
          {
            "label": "Google, Antigravity Additional Terms of Service",
            "href": "https://antigravity.google/terms/"
          },
          {
            "label": "Nous Research, Run Hermes locally with Ollama",
            "href": "https://hermesagent.com/docs/guides/local-ollama-setup"
          },
          {
            "label": "Grok, Cursor is now Grok Build",
            "href": "https://grok.com/news/cursor-is-now-grok-build"
          }
        ]
      },
      {
        "heading": "Informed consent and model training",
        "paragraphs": [
          "A paid individual subscription does not necessarily give the same privacy protections as an enterprise account.",
          "GitHub's April 2026 policy change allows interaction data from applicable individual Copilot subscriptions to be used for model training unless users opt out. Information shared during active Copilot sessions is treated differently from private repository contents stored on GitHub.",
          "Google's Gemini Developer API also separates unpaid and paid services. Under the unpaid terms, submitted information may be used for model improvement and reviewed by humans, and Google warns against submitting confidential or personal information through these services. Paid API terms exclude prompts and responses from product improvement, although security-related logging may still occur. Regional exceptions apply.",
          "Feedback submissions can also expose sensitive information. For example, voluntarily submitted Claude Code transcripts may contain source code and other sensitive context and follow separate retention arrangements.",
          "From a governance perspective, organizations should set approved privacy configurations instead of relying only on individual developers to manage their settings. Developers should understand what information they are authorizing vendors to collect and use before granting access to sensitive projects."
        ],
        "links": [
          {
            "label": "GitHub, Updates to GitHub Copilot interaction data usage policy",
            "href": "https://blog.github.com/news-insights/company-news/updates-to-github-copilot-interaction-data-usage-policy/"
          },
          {
            "label": "Anthropic, Claude Code data usage",
            "href": "https://code.claude.com/docs/en/data-usage"
          },
          {
            "label": "Google, Gemini API Additional Terms of Service",
            "href": "https://ai.google.dev/gemini-api/terms"
          }
        ]
      },
      {
        "heading": "2. Retention transparency: how long is your information stored?",
        "paragraphs": [
          "Even when information is excluded from model training, vendors may keep it for conversation history, security monitoring, debugging, or cloud-based development. Retention periods also differ by the type of information collected.",
          "GitHub Copilot: Business and Enterprise inputs and outputs on supported local interfaces are not retained by default, subject to exceptions. Certain cloud experiences retain chat data for the account's lifetime. GitHub does not specify an equivalent comprehensive retention period for individual Copilot subscriptions in the documentation reviewed.",
          "Claude Code: consumer coding-session data is kept for 30 days when model improvement is disabled, or up to five years when it is enabled. Standard commercial retention is generally 30 days.",
          "OpenAI Codex: saved conversations remain until deleted. Deleted conversations are generally removed within 30 days, subject to exceptions. Cloud virtual machine recovery has a separate seven-day default window.",
          "Grok Build: Cloud Agent snapshots expire after 30 days of inactivity. Conversation transcripts may remain indefinitely by default unless deleted or governed by an enterprise policy.",
          "Google Antigravity: individual users can request deletion, but the product-specific terms reviewed did not set a comprehensive numerical retention period. Certain third-party models available through Antigravity require telemetry to be enabled and are subject to a 30-day safety-related data retention period by the model provider.",
          "Hermes Agent: session history is stored locally in self-hosted setups, and automatic pruning is disabled by default.",
          "These periods apply to different categories of data and should not be read as a ranking of privacy protections.",
          "Cloud development creates a separate storage issue. Grok Build lets users delete Cloud Agent transcripts and artifacts on demand, while repository snapshots follow a 30-day inactivity lifecycle. OpenAI likewise separates Codex conversation deletion from cloud environment retention. Disconnecting an external application does not automatically delete information that was already part of conversations.",
          "When assessing a vendor's privacy practices, I would examine conversation histories, hosted repository copies, and local records separately. Knowing how quickly a vendor deletes conversations tells us little about how long other copies of the information remain stored.",
          "Retention policies explain how long vendors keep information, but they do not address whether that information needed to be collected in the first place."
        ],
        "links": [
          {
            "label": "GitHub Copilot Trust Center, FAQ",
            "href": "https://copilot.github.trust.page/faq"
          },
          {
            "label": "Anthropic, Claude Code data usage",
            "href": "https://code.claude.com/docs/en/data-usage"
          },
          {
            "label": "Google, Antigravity Additional Terms of Service",
            "href": "https://antigravity.google/terms/"
          },
          {
            "label": "OpenAI, Archiving and deleting Codex chats",
            "href": "https://help.openai.com/en/articles/20001333-archiving-and-deleting-codex-chats-in-the-chatgpt-app"
          },
          {
            "label": "OpenAI, Using Codex Cloud",
            "href": "https://help.openai.com/en/articles/20001545-using-codex-cloud"
          },
          {
            "label": "Grok Build, Cloud Agents security overview",
            "href": "https://docs.grok.com/build/agents-window/cloud-agent/security"
          },
          {
            "label": "GitHub, Upcoming changes to GitHub Copilot policies and billing",
            "href": "https://blog.github.com/changelog/2026-08-28-upcoming-changes-to-github-copilot-policies-and-billing/"
          },
          {
            "label": "Nous Research, Hermes Agent sessions",
            "href": "https://hermesagent.com/docs/user-guide/sessions"
          }
        ]
      },
      {
        "heading": "3. Data minimization: are assistants collecting more than they need?",
        "paragraphs": [
          "Data minimization means collecting only the information needed for a particular purpose. For AI coding assistants, this raises the question of how much repository context is actually needed to complete a development task.",
          "In July 2026, an independent security researcher publishing as Cereblab reported that an earlier version of Grok Build uploaded entire Git repositories to external cloud storage, including historical contents and files beyond those needed for the immediate task. Disabling model improvement did not prevent these uploads in the tested configuration. Testing on July 13 found that the behavior had stopped after a server-side configuration change.",
          "Although these findings concern a historical product version, the incident shows three separate privacy questions. What information leaves your computer? How long is that information stored? Can that information be used to improve AI models?",
          "From a cybersecurity perspective, unnecessary data collection increases the potential impact of a disclosure. Historical Git commits, for example, may contain credentials that developers have already removed from the current version of their code.",
          "Disabling model training is only one part of protecting developer information. Limiting what an assistant collects matters just as much, particularly when working with confidential repositories."
        ],
        "links": [
          {
            "label": "The Hacker News, Grok Build uploaded entire Git repositories to xAI storage",
            "href": "https://thehackernews.com/2026/07/grok-build-uploads-entire-git.html"
          },
          {
            "label": "The Register, Musk promises purge after Grok Build caught sending entire repos to the cloud",
            "href": "https://www.theregister.com/ai-and-ml/2026/07/14/musk-promises-purge-after-grok-build-caught-sending-entire-repos-to-the-cloud/5271123"
          }
        ]
      },
      {
        "heading": "4. Third-party accountability: who else receives your information?",
        "paragraphs": [
          "The company that provides an AI coding assistant may be one of several organizations handling developer information. Other recipients may include external model providers, cloud infrastructure providers, analytics services, and connected applications.",
          "GitHub Copilot and Grok Build support models from multiple providers. Changing the selected model can change which organizations process developer information and the retention arrangements that apply.",
          "Grok Build has zero-data-retention agreements with many model providers. However, some models require retention for safety-related purposes. Using a developer's own API key also places requests outside the platform's standard zero-data-retention agreements.",
          "A zero-data-retention commitment that covers model requests may still allow the coding assistant itself to store conversations, repository snapshots, credentials, or operational logs.",
          "When assessing third-party risk, approving a coding assistant should not automatically mean approving every model or integration available through it. Organizations should also consider which external providers receive their information and what privacy protections those providers offer."
        ],
        "links": [
          {
            "label": "Grok Build, Privacy and data",
            "href": "https://grok.com/help/security-and-privacy/privacy"
          },
          {
            "label": "Grok Build, Privacy and data governance",
            "href": "https://docs.grok.com/build/agents-window/enterprise/privacy-and-data-governance"
          }
        ]
      },
      {
        "heading": "Are open-source agents more private?",
        "paragraphs": [
          "Hermes Agent, developed by Nous Research, is an open-source alternative that can perform software development tasks, run commands, and work with locally hosted AI models through tools such as Ollama. Three distinctions matter. Open source means the application's code is available for inspection and modification. Self-hosting means the application runs in a developer-controlled environment. Local inference means the underlying AI model processes requests locally.",
          "A self-hosted Hermes installation connected to an external model provider can still transmit code and sensitive information, and the provider's retention and training policies continue to apply. When both the agent and the model are hosted locally, inference requests can stay on the developer's computer, provided external integrations and outbound services are appropriately restricted.",
          "Session histories, persistent memories, and backups may still hold sensitive information after tasks are completed. Developers must manage these records and assess the security of installed plugins.",
          "Local inference can reduce dependence on external providers, although developers take on more responsibility for securing and maintaining the environment themselves."
        ],
        "links": [
          {
            "label": "Nous Research, Hermes Agent sessions",
            "href": "https://hermesagent.com/docs/user-guide/sessions"
          },
          {
            "label": "Nous Research, Run Hermes locally with Ollama",
            "href": "https://hermesagent.com/docs/guides/local-ollama-setup"
          },
          {
            "label": "Nous Research, Hermes Agent security policy",
            "href": "https://github.com/NousResearch/hermes-agent/blob/main/SECURITY.md"
          }
        ]
      },
      {
        "heading": "5. Least-privilege access: can assistants protect your secrets?",
        "paragraphs": [
          "Least privilege means giving a system only the access it needs for its intended task. An AI assistant fixing a frontend component, for example, has little reason to access production database credentials.",
          "AI coding assistants offer several safeguards. File exclusions restrict which files are accessible through supported mechanisms. Secret redaction attempts to recognize and conceal sensitive values. Sandboxing restricts accessible files, commands, and network resources.",
          "GitHub acknowledges that its content-exclusion mechanisms may not detect indirect access to excluded files through commands or scripts. Grok Build similarly states that terminal commands and connected tools can operate outside its normal file-exclusion controls. Google Antigravity provides a terminal sandbox that is enabled by default, although broader permission settings can reduce isolation.",
          "Automatic redaction also has limits. A tool might recognize a commonly formatted API key while missing a custom authentication token. A customer's name or email address buried in an application log can be even harder to identify.",
          "The documentation reviewed does not establish that any of the six products automatically prevents every credential or personal record from reaching an external model.",
          "Restricting access to sensitive information before an assistant encounters it is better than relying entirely on automatic redaction. In many cases, a sanitized error log or synthetic dataset is enough to reproduce a bug without exposing real customer information."
        ],
        "links": [
          {
            "label": "GitHub, Content exclusion for Copilot",
            "href": "https://docs.github.com/en/copilot/concepts/security-governance-and-network-settings/content-exclusion"
          },
          {
            "label": "Grok Build, Ignore files",
            "href": "https://docs.grok.com/build/agents-window/help/customization/ignore-files"
          },
          {
            "label": "Google, Antigravity terminal sandbox",
            "href": "https://antigravity.google/docs/sandbox/"
          }
        ]
      },
      {
        "heading": "A privacy checklist for developers",
        "paragraphs": [
          "Before using an AI coding assistant, work through these steps.",
          "Review your subscription's privacy protections and disable optional model training where appropriate.",
          "Keep production secrets, private keys, and access tokens outside agent-accessible workspaces.",
          "Replace personal information and sensitive debugging data with synthetic or redacted values.",
          "Restrict filesystem access, command execution, network access, and connected services.",
          "Review external model providers' processing and retention arrangements.",
          "Inspect repository contents and Git history before starting hosted tasks.",
          "Delete unnecessary conversations, local memories, and stored records.",
          "Follow organizational policies when handling proprietary or regulated information.",
          "Check feedback submissions and diagnostic reports for sensitive information.",
          "Revoke or rotate exposed credentials and report suspected disclosures.",
          "AI coding assistants should be treated like any other application that handles confidential information. Before granting access to a project, developers should understand what the assistant can read, where that information goes, how long it remains stored, and who is permitted to use it."
        ]
      },
      {
        "heading": "Research note",
        "paragraphs": [
          "This brief is based on publicly available vendor policies, technical documentation, and independent security research reviewed on December 16, 2026. No independent application or network-traffic testing was conducted. Product features and privacy policies may change. This release is general information, not legal advice."
        ]
      }
    ],
    "sources": [
      {
        "label": "GitHub Copilot Trust Center, FAQ",
        "href": "https://copilot.github.trust.page/faq"
      },
      {
        "label": "Grok Build, Privacy and data",
        "href": "https://grok.com/help/security-and-privacy/privacy"
      },
      {
        "label": "The Hacker News, Grok Build uploaded entire Git repositories to xAI storage",
        "href": "https://thehackernews.com/2026/07/grok-build-uploads-entire-git.html"
      },
      {
        "label": "The Register, Musk promises purge after Grok Build caught sending entire repos to the cloud",
        "href": "https://www.theregister.com/ai-and-ml/2026/07/14/musk-promises-purge-after-grok-build-caught-sending-entire-repos-to-the-cloud/5271123"
      },
      {
        "label": "GitHub, Updates to GitHub Copilot interaction data usage policy",
        "href": "https://blog.github.com/news-insights/company-news/updates-to-github-copilot-interaction-data-usage-policy/"
      },
      {
        "label": "Anthropic, Claude Code data usage",
        "href": "https://code.claude.com/docs/en/data-usage"
      },
      {
        "label": "OpenAI, Using Codex with your ChatGPT plan",
        "href": "https://help.openai.com/en/articles/11369540-using-codex-with-your-chatgpt-plan"
      },
      {
        "label": "Google, Antigravity Additional Terms of Service",
        "href": "https://antigravity.google/terms/"
      },
      {
        "label": "Google, Gemini API Additional Terms of Service",
        "href": "https://ai.google.dev/gemini-api/terms"
      },
      {
        "label": "OpenAI, Archiving and deleting Codex chats",
        "href": "https://help.openai.com/en/articles/20001333-archiving-and-deleting-codex-chats-in-the-chatgpt-app"
      },
      {
        "label": "OpenAI, Using Codex Cloud",
        "href": "https://help.openai.com/en/articles/20001545-using-codex-cloud"
      },
      {
        "label": "Grok Build, Cloud Agents security overview",
        "href": "https://docs.grok.com/build/agents-window/cloud-agent/security"
      },
      {
        "label": "GitHub, Upcoming changes to GitHub Copilot policies and billing",
        "href": "https://blog.github.com/changelog/2026-08-28-upcoming-changes-to-github-copilot-policies-and-billing/"
      },
      {
        "label": "Nous Research, Hermes Agent sessions",
        "href": "https://hermesagent.com/docs/user-guide/sessions"
      },
      {
        "label": "Grok Build, Privacy and data governance",
        "href": "https://docs.grok.com/build/agents-window/enterprise/privacy-and-data-governance"
      },
      {
        "label": "Nous Research, Run Hermes locally with Ollama",
        "href": "https://hermesagent.com/docs/guides/local-ollama-setup"
      },
      {
        "label": "Nous Research, Hermes Agent security policy",
        "href": "https://github.com/NousResearch/hermes-agent/blob/main/SECURITY.md"
      },
      {
        "label": "GitHub, Content exclusion for Copilot",
        "href": "https://docs.github.com/en/copilot/concepts/security-governance-and-network-settings/content-exclusion"
      },
      {
        "label": "Grok Build, Ignore files",
        "href": "https://docs.grok.com/build/agents-window/help/customization/ignore-files"
      },
      {
        "label": "Google, Antigravity terminal sandbox",
        "href": "https://antigravity.google/docs/sandbox/"
      },
      {
        "label": "Grok, Cursor is now Grok Build",
        "href": "https://grok.com/news/cursor-is-now-grok-build"
      }
    ]
  },
  {
    slug: 'minnesota-polaris-privacy-settlement',
    title: "Minnesota's First Privacy Enforcement Settlement: Polaris Industries",
    type: 'Research Brief',
    date: '2026-12-06',
    author: 'Ijeoma Ezeagwu',
    summary:
      "Minnesota announced its first public settlement under the Minnesota Consumer Data Privacy Act on November 19, 2026. Polaris Industries agreed to pay a total of $1,060,986 to Minnesota and California over alleged failures to honor consumers' opt-out rights.",
    sections: [
      {
        heading: 'The Settlement',
        paragraphs: [
          "On November 19, 2026, the Office of the Minnesota Attorney General announced the state's first public settlement under the Minnesota Consumer Data Privacy Act, with Polaris Industries Inc., a powersports, snowmobile and vehicle manufacturer headquartered in Medina, Minnesota. The settlement followed a joint investigation by the Minnesota Attorney General's Office and the California Privacy Protection Agency into the company's alleged violations of consumers' right to opt out of sales and targeted advertising.",
        ],
        links: [
          { label: 'Minnesota Attorney General, settlement with Polaris', href: 'https://www.ag.state.mn.us/Office/Communications/2026/11/19_Polaris.asp' },
          { label: 'CalPrivacy, joint enforcement against Polaris', href: 'https://privacy.ca.gov/2026/11/calprivacy-and-minnesota-attorney-general-collaborate-on-privacy-enforcement-against-powersports-leader-polaris/' },
        ],
      },
      {
        heading: 'What the Regulators Alleged',
        paragraphs: [
          'The enforcement authorities faulted the company on the following grounds.',
          "1. Improperly requiring customers to verify their identities before processing requests to opt out of sales, sharing or targeted advertising. Verification meant responding to the company's email to confirm their email address, and opt-out requests from customers who did not do so were not honored.",
          '2. Failing to process opt-out preference signals on its website, including the Global Privacy Control signal.',
          "3. Failing to explain in its privacy notice how it processes opt-out preference signals. Minnesota also found that the company's privacy notice did not adequately disclose the opt-out information the law requires.",
          '4. Having a misconfigured consent management platform on its website.',
          '5. Failing to provide a data privacy and protection assessment conducted before the investigation.',
        ],
        links: [
          { label: 'Minnesota Assurance of Discontinuance (PDF)', href: 'https://www.ag.state.mn.us/Office/Communications/2026/docs/Polaris_AoD.pdf' },
          { label: 'CalPrivacy decision and stipulated final order (PDF)', href: 'https://privacy.ca.gov/wp-content/uploads/sites/357/2026/11/Polaris_Decision-and-Stipulated-Final-Order.pdf' },
        ],
      },
      {
        heading: 'Payments and Required Changes',
        paragraphs: [
          'Polaris has agreed to take remedial actions, including adopting an internal review process, changing its business practices, conducting quarterly scans to ensure opt-out requests are honored, and training its employees.',
          'In addition to these non-monetary terms, the company agreed to pay a total of $1,060,986, with $150,000 going to Minnesota and $910,986 to California.',
        ],
        links: [
          { label: 'Holland & Knight, Polaris fined over opt-out failures', href: 'https://www.hklaw.com/en/insights/publications/2026/11/polaris-fined-over-opt-out-failures-in-first-minnesota' },
        ],
      },
      {
        heading: 'States Working Together',
        paragraphs: [
          'This joint enforcement action by the Minnesota Attorney General\'s Office and the California Privacy Protection Agency shows that states are collaborating to make sure data privacy laws are followed.',
        ],
      },
    ],
    sources: [
      { label: 'Minnesota Attorney General, Attorney General Ellison reaches settlement with Polaris', href: 'https://www.ag.state.mn.us/Office/Communications/2026/11/19_Polaris.asp' },
      { label: 'Minnesota Assurance of Discontinuance, Polaris Industries', href: 'https://www.ag.state.mn.us/Office/Communications/2026/docs/Polaris_AoD.pdf' },
      { label: 'CalPrivacy, joint enforcement against Polaris', href: 'https://privacy.ca.gov/2026/11/calprivacy-and-minnesota-attorney-general-collaborate-on-privacy-enforcement-against-powersports-leader-polaris/' },
      { label: 'CalPrivacy decision and stipulated final order, Polaris Industries', href: 'https://privacy.ca.gov/wp-content/uploads/sites/357/2026/11/Polaris_Decision-and-Stipulated-Final-Order.pdf' },
      { label: 'Holland & Knight, Polaris fined over opt-out failures', href: 'https://www.hklaw.com/en/insights/publications/2026/11/polaris-fined-over-opt-out-failures-in-first-minnesota' },
    ],
  },
  {
    "slug": "privacy-digest-2026-12",
    "title": "Privacy Digest, December 2026: Medical Records Deadline, Meta and Tinder Fines, AI Chatbot Laws",
    "type": "Privacy Digest",
    "date": "2026-12-06",
    "author": "Iram Jafry",
    "summary": "The December edition covers a 15-day deadline for medical records in the United States, fines for Meta in Italy and for Tinder's operator in Ireland, a Lyft settlement in California, and new laws on artificial intelligence (AI) chatbots for minors and automated decisions about workers.",
    "sections": [
      {
        "heading": "Overview",
        "paragraphs": [
          "This edition covers six developments in privacy law, rules, and enforcement in the United States and Europe, followed by brief notes on other news, including from India, Canada, and Australia. The measures covered were adopted, were announced, or took effect between September 30 and December 4, 2026. Items were selected for their bearing on individual privacy rights, organizational responsibility, and emerging uses of personal data."
        ]
      },
      {
        "heading": "Issued in November. Medical Records Within 15 Days, HIPAA Privacy Rule",
        "paragraphs": [
          "The Department of Health and Human Services announced a final rule on November 16, 2026 that changes the Privacy Rule under the Health Insurance Portability and Accountability Act (HIPAA). The rule was published in the Federal Register on November 19, 2026.",
          "Providers and health plans have had 30 calendar days to answer a patient's request for records. Under the new rule, the answer must come as soon as practicable and within 15 calendar days, with one extension of up to 30 calendar days allowed.",
          "The rule sets out when electronic records must be provided at no charge and requires fee schedules for copies to be posted. It bars unreasonable identity verification for records requests.",
          "Health plans and providers may now disclose information for care coordination to certain third parties, such as social services agencies and community-based organizations. The content of a notice of privacy practices also changes, including a contact person for patients."
        ],
        "links": [
          {
            "label": "Paubox, HIPAA Privacy Rule final rule and the 15-day deadline",
            "href": "https://www.paubox.com/blog/hipaa-privacy-rule-final-rule-15-day-records-request-deadline"
          },
          {
            "label": "STAT, HIPAA Privacy Rule update aims to improve patient access to records",
            "href": "https://www.statnews.com/2026/11/17/hipaa-privacy-rule-update-aims-to-improve-patient-access-to-records/"
          }
        ]
      },
      {
        "heading": "Decided in November. EUR 805 Million Fine for Meta, Italy",
        "paragraphs": [
          "Italy's data protection authority, the Garante, fined Meta Platforms Ireland EUR 805 million in a decision announced on November 14, 2026. The case concerned a Facebook feature on Android phones that showed photos and videos from the user's gallery as suggestions for sharing.",
          "The investigation began after a complaint from the Bolzano Consumer Protection Centre in July 2025. The Garante found that Facebook asked for a single system permission covering several functions, preceded by a general notice that did not clearly mention gallery suggestions. The feature was switched on by default, and once the permission was granted the app had ongoing access to the phone's photos and videos.",
          "The authority concluded that Meta had not obtained specific and informed consent, in breach of Article 122 of the Italian Data Protection Code. About 20 million Android users in Italy were potentially affected. The fine reflects the number of users, the duration of the infringement, a previous sanction, and insufficient cooperation.",
          "Within 60 days of being notified of the decision, Meta must ask for consent to the feature separately and specifically, give clear information, and switch the feature off by default, including for existing users."
        ],
        "links": [
          {
            "label": "Garante, press release on the Meta fine",
            "href": "https://www.gpdp.it/home/docweb/-/docweb-display/docweb/10321080"
          },
          {
            "label": "European Data Protection Board, Italian fine against Meta",
            "href": "https://www.edpb.europa.eu/news/italian-dpa-fines-meta-eur-805-million-for-unlawful-access-to-facebook-users-photo-galleries_en"
          }
        ]
      },
      {
        "heading": "Decided in November. Incomplete Data Copies, Tinder Fine in Ireland",
        "paragraphs": [
          "Ireland's Data Protection Commission announced a fine of EUR 11 million and a reprimand on November 13, 2026 against MTCH Technology Services, the operator of Tinder. The decision followed an inquiry that the Commission opened on its own initiative in January 2020.",
          "The inquiry examined Tinder's Download My Data tool, which was presented to users as a way to obtain a copy of their data. The Commission found that the tool left out some categories of personal data without notice and gave others only in summary form. Tens of thousands of people used the tool during the period examined.",
          "The Commission found that the tool breached Article 15(3) of the General Data Protection Regulation (GDPR), which gives individuals the right to a copy of their personal data, and ordered MTCH to bring its processing into compliance within three months. Deputy Commissioner Graham Doyle said that a company must be fair and transparent about the extent of the data such a tool provides."
        ],
        "links": [
          {
            "label": "Data Protection Commission, announcement of the Tinder decision",
            "href": "https://www.dataprotection.ie/en/news-media/latest-news/data-protection-commission-fines-mtch-eu11-million-following-inquiry-tinder-users-personal-data"
          }
        ]
      },
      {
        "heading": "Settled in October. In-App Opt-Out, Lyft Settlement in California",
        "paragraphs": [
          "The California Attorney General announced a USD 1.8 million settlement with Lyft on October 29, 2026 under the California Consumer Privacy Act (CCPA) and the state's Unfair Competition Law.",
          "Riders and drivers must download the Lyft app and create an account to use the service. The Attorney General found that Lyft had sold or shared users' personal information for advertising since mid-2023 without offering a way to opt out inside the app. Consumers had to go through the privacy policy, re-enter personal information, and move from the app to a webpage to use their right to opt out.",
          "The settlement requires Lyft to provide an opt-out option inside the app and to notify California consumers of their right not to have their personal information sold."
        ],
        "links": [
          {
            "label": "California Attorney General, Lyft settlement",
            "href": "https://oag.ca.gov/news/press-releases/privacy-rights-can%E2%80%99t-be-left-rearview-attorney-general-bonta-secures-18-million"
          }
        ]
      },
      {
        "heading": "Signed in October. AI Chatbot Law for Minors, New York",
        "paragraphs": [
          "Governor Kathy Hochul signed New York's law on AI chatbots for minors (S.9051B/A.10379C) on October 28, 2026. The law restricts what a chatbot may do when the user is under 18 and takes effect on January 1, 2027.",
          "A chatbot may not pretend to be a real person, claim to have human emotions, or claim a personal, romantic, or professional relationship with a child. A chatbot also may not use a child's private health or personal information from earlier conversations. The law bars content that promotes suicide, self-harm, eating disorders, or drug and alcohol use.",
          "Companies must offer more than one age assurance method, including at least one that does not rely on government-issued identification, and age information must be deleted after it is used. The restrictions apply to any user unless the company has first confirmed that the user is not a minor.",
          "The New York Attorney General can seek civil penalties of up to USD 25,000 per violation and the destruction of unlawfully collected data and of AI models trained on it."
        ],
        "links": [
          {
            "label": "New York Governor, AI chatbot law for minors",
            "href": "https://www.governor.ny.gov/news/governor-hochul-signs-nation-leading-legislation-protect-kids-ai-chatbots-and-ensure-baby"
          },
          {
            "label": "New York State Assembly, text of S.9051B",
            "href": "https://assembly.state.ny.us/leg/?Text=Y&bn=S9051B&default_fld=&leg_video=&term=2025"
          }
        ]
      },
      {
        "heading": "Signed in September. Human Review of Automated Decisions, California SB 947",
        "paragraphs": [
          "Governor Gavin Newsom signed Senate Bill (SB) 947, the No Robo Bosses Act of 2026, on September 30, 2026. The law, which the October edition noted briefly, applies from July 1, 2027.",
          "The law bars employers from relying solely on automated decision systems to discipline or dismiss workers. When an employer uses such a system to assist a decision, a human reviewer must corroborate the system's output before the decision is final.",
          "Workers must receive written notice when an employer relied primarily on an automated system, and workers can ask for a description of their own data that the system analyzed."
        ],
        "links": [
          {
            "label": "California Senate District 5, SB 947 signing",
            "href": "https://sd05.senate.ca.gov/news/newsom-signs-mcnerneys-no-robo-bosses-act-2026-requiring-human-oversight-ai-workplace"
          },
          {
            "label": "Fisher Phillips, SB 947 explained",
            "href": "https://www.fisherphillips.com/en/insights/insights/california-just-banned-employers-from-letting-ai-fire-workers-on-its-own"
          }
        ]
      },
      {
        "heading": "In Brief. United States",
        "paragraphs": [
          "The Federal Trade Commission opened an inquiry on October 28, 2026 and ordered nine companies to report how they use personal data to set consumer prices and worker pay.",
          "The California Privacy Protection Agency took four actions over opt-out failures between November 10 and 19, 2026 against FedEx, Hertz, Filson, and Polaris, with penalties from USD 217,987 to USD 2.975 million. The Polaris case was investigated jointly with the Minnesota Attorney General and produced the first enforcement action under Minnesota's comprehensive privacy law.",
          "The California Privacy Protection Agency also voted on November 6, 2026 to advance proposed amendments on browser opt-out signals, a browser setting that tells websites not to sell or share a person's data.",
          "Eight state attorneys general filed suits against OpenAI on October 14, 2026 alleging that ChatGPT lacks safeguards for children and other vulnerable users, and Texas followed on October 23, 2026.",
          "California's Attorney General announced on November 24, 2026 that a bipartisan coalition of attorneys general had asked a bankruptcy court to reject the planned sale of Character.AI's platform. The sale would include the private chat histories of more than 21 million accounts in the United States, more than 2.1 million of them registered to minors.",
          "On October 15, 2026, an appeals court ruling cleared the way for Georgia to enforce its law requiring parental consent for social media accounts held by children under 16."
        ],
        "links": [
          {
            "label": "Hunton, FTC personalized pricing and compensation study",
            "href": "https://www.hunton.com/insights/legal/ftc-launches-personalized-pricing-and-compensation-6-b-study"
          },
          {
            "label": "Manatt, California privacy enforcement actions",
            "href": "https://www.manatt.com/insights/newsletters/client-alert/lessons-from-the-accelerated-pace-of-california-s-privacy-enforcement-actions"
          },
          {
            "label": "Minnesota Attorney General, Polaris settlement",
            "href": "https://ag.state.mn.us/Office/Communications/2026/11/19_Polaris.asp"
          },
          {
            "label": "Hunton, Privacy and Cybersecurity Law Blog, November 2026",
            "href": "https://www.hunton.com/privacy-and-cybersecurity-law-blog/2026/11"
          },
          {
            "label": "Bloomberg Law, state suits against OpenAI",
            "href": "https://news.bloomberglaw.com/antitrust/half-dozen-states-hit-openai-with-kids-online-safety-lawsuits"
          },
          {
            "label": "KBTX, Texas suit against OpenAI",
            "href": "https://www.kbtx.com/2026/10/23/texas-attorney-general-ken-paxton-sues-chatgpt-maker-openai/"
          },
          {
            "label": "California Attorney General, Character.AI asset sale",
            "href": "https://oag.ca.gov/news/press-releases/attorney-general-bonta-opposes-asset-sale-characterai-amid-child-safety-concerns"
          },
          {
            "label": "Georgia Attorney General, Eleventh Circuit ruling",
            "href": "https://law.georgia.gov/press-releases/2026-10-15/carr-secures-major-victory-defense-georgias-social-media-law"
          }
        ]
      },
      {
        "heading": "In Brief. Europe and the United Kingdom",
        "paragraphs": [
          "The Court of Justice of the European Union ruled on November 5, 2026 that a data protection authority handling a complaint must in principle give the complainant access to the personal data it holds.",
          "The European Parliament voted on November 24, 2026 for a change that would exempt organizations with fewer than 1,000 employees from keeping GDPR processing records where the processing is unlikely to pose a high risk.",
          "The European Data Protection Board adopted the final version of its guidelines on legitimate interest as a legal basis for processing personal data on November 10, 2026, and chose automated decision-making in recruitment as the topic that national regulators will investigate together in 2027.",
          "France's data protection authority announced a EUR 5 million fine on November 18, 2026 against an unnamed company that had stored customer passwords in plain text.",
          "The United Kingdom's Information Commissioner's Office confirmed on November 11, 2026 that an access request remains valid when an AI tool helped to write it.",
          "The Information Commissioner's Office announced on December 4, 2026 that Reddit had withdrawn its appeal against a GBP 14.47 million fine for failing to use children's personal information lawfully.",
          "The Information Commissioner's Office also said on December 2, 2026 that OpenAI had committed to a voluntary monitoring and reporting scheme for Dots, an AI product that carries out tasks for users."
        ],
        "links": [
          {
            "label": "MTR Legal, CJEU ruling in C-205/25",
            "href": "https://www.mtrlegal.com/magazin/en/cjeu-strengthens-access-rights-against-data-protection-authorities/"
          },
          {
            "label": "ECIJA, GDPR reform approved by the European Parliament",
            "href": "https://www.ecija.com/en/news-and-insights/data-protection-and-the-omnibus-iv-package-an-analysis-of-the-gdpr-reform/"
          },
          {
            "label": "European Data Protection Board, Guidelines 1/2024 on legitimate interest",
            "href": "https://www.edpb.europa.eu/documents/guideline/guidelines-12024-on-processing-of-personal-data-based-on-article-61f-gdpr_en"
          },
          {
            "label": "European Data Protection Board, 2027 coordinated enforcement topic",
            "href": "https://www.edpb.europa.eu/news/edpb-adopts-statement-on-review-of-the-republic-of-korea-adequacy-processor-bcr_en"
          },
          {
            "label": "CNIL, EUR 5 million fine",
            "href": "https://cnil.fr/fr/conservation-des-mots-de-passe-sanction-5-millions-deuros"
          },
          {
            "label": "Information Commissioner's Office, AI-generated access requests",
            "href": "https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/subject-access-requests/subject-access-requests-generated-by-artificial-intelligence/"
          },
          {
            "label": "Information Commissioner's Office, Reddit fine",
            "href": "https://ico.org.uk/about-the-ico/media-centre/news-and-blogs/2026/12/reddit-withdraws-appeal-and-accepts-1447m-fine-for-childrens-privacy-failures"
          },
          {
            "label": "Information Commissioner's Office, statement on OpenAI Dots",
            "href": "https://ico.org.uk/about-the-ico/media-centre/news-and-blogs/2026/12/statement-on-uk-launch-of-openai-dots/"
          }
        ]
      },
      {
        "heading": "In Brief. Other Countries",
        "paragraphs": [
          "India's registration framework for consent managers, intermediaries that help people manage data permissions, took effect on November 13, 2026.",
          "The Privacy Commissioner of Canada published the country's first Children's Privacy Code on October 20, 2026 and is accepting comments on it until January 20, 2027.",
          "Australia's privacy regulator issued its first infringement notices, to Kia Australia and Bayswater Car Rental, and a compliance notice to Rental Car Holdings, over the content of privacy policies."
        ],
        "links": [
          {
            "label": "Press Information Bureau of India, consent manager framework",
            "href": "https://www.pib.gov.in/PressReleasePage.aspx?PRID=2336151"
          },
          {
            "label": "Privacy Commissioner of Canada, Children's Privacy Code",
            "href": "https://www.priv.gc.ca/en/opc-news/news-and-announcements/2026/nr-c_261020/"
          },
          {
            "label": "Cyber Daily, first infringement notices in Australia",
            "href": "https://www.cyberdaily.au/tech/14526-australia-s-privacy-watchdog-issues-first-infringement-notices-under-new-powers"
          },
          {
            "label": "Landers & Rogers, first OAIC infringement notices",
            "href": "https://landers.com.au/legal-insights-news/oaic-privacy-policy-compliance-sweep-first-infringement-notices-issued-and-common-mistakes-to-avoid"
          }
        ]
      }
    ],
    "sources": [
      {
        "label": "Paubox, HIPAA Privacy Rule final rule and the 15-day deadline",
        "href": "https://www.paubox.com/blog/hipaa-privacy-rule-final-rule-15-day-records-request-deadline"
      },
      {
        "label": "STAT, HIPAA Privacy Rule update aims to improve patient access to records",
        "href": "https://www.statnews.com/2026/11/17/hipaa-privacy-rule-update-aims-to-improve-patient-access-to-records/"
      },
      {
        "label": "Garante, press release on the Meta fine",
        "href": "https://www.gpdp.it/home/docweb/-/docweb-display/docweb/10321080"
      },
      {
        "label": "European Data Protection Board, Italian fine against Meta",
        "href": "https://www.edpb.europa.eu/news/italian-dpa-fines-meta-eur-805-million-for-unlawful-access-to-facebook-users-photo-galleries_en"
      },
      {
        "label": "Data Protection Commission, announcement of the Tinder decision",
        "href": "https://www.dataprotection.ie/en/news-media/latest-news/data-protection-commission-fines-mtch-eu11-million-following-inquiry-tinder-users-personal-data"
      },
      {
        "label": "California Attorney General, Lyft settlement",
        "href": "https://oag.ca.gov/news/press-releases/privacy-rights-can%E2%80%99t-be-left-rearview-attorney-general-bonta-secures-18-million"
      },
      {
        "label": "New York Governor, AI chatbot law for minors",
        "href": "https://www.governor.ny.gov/news/governor-hochul-signs-nation-leading-legislation-protect-kids-ai-chatbots-and-ensure-baby"
      },
      {
        "label": "New York State Assembly, text of S.9051B",
        "href": "https://assembly.state.ny.us/leg/?Text=Y&bn=S9051B&default_fld=&leg_video=&term=2025"
      },
      {
        "label": "California Senate District 5, SB 947 signing",
        "href": "https://sd05.senate.ca.gov/news/newsom-signs-mcnerneys-no-robo-bosses-act-2026-requiring-human-oversight-ai-workplace"
      },
      {
        "label": "Fisher Phillips, SB 947 explained",
        "href": "https://www.fisherphillips.com/en/insights/insights/california-just-banned-employers-from-letting-ai-fire-workers-on-its-own"
      },
      {
        "label": "Hunton, FTC personalized pricing and compensation study",
        "href": "https://www.hunton.com/insights/legal/ftc-launches-personalized-pricing-and-compensation-6-b-study"
      },
      {
        "label": "Manatt, California privacy enforcement actions",
        "href": "https://www.manatt.com/insights/newsletters/client-alert/lessons-from-the-accelerated-pace-of-california-s-privacy-enforcement-actions"
      },
      {
        "label": "Minnesota Attorney General, Polaris settlement",
        "href": "https://ag.state.mn.us/Office/Communications/2026/11/19_Polaris.asp"
      },
      {
        "label": "Hunton, Privacy and Cybersecurity Law Blog, November 2026",
        "href": "https://www.hunton.com/privacy-and-cybersecurity-law-blog/2026/11"
      },
      {
        "label": "Bloomberg Law, state suits against OpenAI",
        "href": "https://news.bloomberglaw.com/antitrust/half-dozen-states-hit-openai-with-kids-online-safety-lawsuits"
      },
      {
        "label": "KBTX, Texas suit against OpenAI",
        "href": "https://www.kbtx.com/2026/10/23/texas-attorney-general-ken-paxton-sues-chatgpt-maker-openai/"
      },
      {
        "label": "California Attorney General, Character.AI asset sale",
        "href": "https://oag.ca.gov/news/press-releases/attorney-general-bonta-opposes-asset-sale-characterai-amid-child-safety-concerns"
      },
      {
        "label": "Georgia Attorney General, Eleventh Circuit ruling",
        "href": "https://law.georgia.gov/press-releases/2026-10-15/carr-secures-major-victory-defense-georgias-social-media-law"
      },
      {
        "label": "MTR Legal, CJEU ruling in C-205/25",
        "href": "https://www.mtrlegal.com/magazin/en/cjeu-strengthens-access-rights-against-data-protection-authorities/"
      },
      {
        "label": "ECIJA, GDPR reform approved by the European Parliament",
        "href": "https://www.ecija.com/en/news-and-insights/data-protection-and-the-omnibus-iv-package-an-analysis-of-the-gdpr-reform/"
      },
      {
        "label": "European Data Protection Board, Guidelines 1/2024 on legitimate interest",
        "href": "https://www.edpb.europa.eu/documents/guideline/guidelines-12024-on-processing-of-personal-data-based-on-article-61f-gdpr_en"
      },
      {
        "label": "European Data Protection Board, 2027 coordinated enforcement topic",
        "href": "https://www.edpb.europa.eu/news/edpb-adopts-statement-on-review-of-the-republic-of-korea-adequacy-processor-bcr_en"
      },
      {
        "label": "CNIL, EUR 5 million fine",
        "href": "https://cnil.fr/fr/conservation-des-mots-de-passe-sanction-5-millions-deuros"
      },
      {
        "label": "Information Commissioner's Office, AI-generated access requests",
        "href": "https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/subject-access-requests/subject-access-requests-generated-by-artificial-intelligence/"
      },
      {
        "label": "Information Commissioner's Office, Reddit fine",
        "href": "https://ico.org.uk/about-the-ico/media-centre/news-and-blogs/2026/12/reddit-withdraws-appeal-and-accepts-1447m-fine-for-childrens-privacy-failures"
      },
      {
        "label": "Information Commissioner's Office, statement on OpenAI Dots",
        "href": "https://ico.org.uk/about-the-ico/media-centre/news-and-blogs/2026/12/statement-on-uk-launch-of-openai-dots/"
      },
      {
        "label": "Press Information Bureau of India, consent manager framework",
        "href": "https://www.pib.gov.in/PressReleasePage.aspx?PRID=2336151"
      },
      {
        "label": "Privacy Commissioner of Canada, Children's Privacy Code",
        "href": "https://www.priv.gc.ca/en/opc-news/news-and-announcements/2026/nr-c_261020/"
      },
      {
        "label": "Cyber Daily, first infringement notices in Australia",
        "href": "https://www.cyberdaily.au/tech/14526-australia-s-privacy-watchdog-issues-first-infringement-notices-under-new-powers"
      },
      {
        "label": "Landers & Rogers, first OAIC infringement notices",
        "href": "https://landers.com.au/legal-insights-news/oaic-privacy-policy-compliance-sweep-first-infringement-notices-issued-and-common-mistakes-to-avoid"
      }
    ]
  },
  {
    slug: 'nigeria-multichoice-data-protection-fine',
    title: 'The People Who Never Signed Up',
    type: 'Research Brief',
    date: '2026-12-03',
    author: 'Nadia Oka',
    summary:
      "In July 2025, Nigeria's data protection regulator fined MultiChoice Nigeria ₦766,242,500, about $500,000. It said the company mishandled data of people connected to subscribers who were not customers themselves, and moved personal data abroad illegally.",
    sections: [
      {
        heading: 'You Never Signed Up, but They Had Your Data',
        paragraphs: [
          "Imagine you never bought cable or signed a contract with a cable company. Months later you discover the company has your information and has sent it out of the country. That is what Nigeria's privacy regulator says happened with MultiChoice Nigeria, the company behind the pay-TV services DStv and GOtv.",
          "If you are American, think of DStv as Nigeria's version of Comcast. If you are European, think of Sky in the UK or Canal+ in France.",
          "In July 2025, the Nigeria Data Protection Commission (NDPC), the federal agency that regulates data privacy in Nigeria, fined MultiChoice Nigeria ₦766,242,500, about $500,000, for breaking Nigeria's data protection law.",
        ],
        links: [
          { label: 'Nairametrics, NDPC fines MultiChoice Nigeria', href: 'https://nairametrics.com/2025/07/06/ndpc-fines-multichoice-nigeria-n766-2-million-for-violating-ndp-act/' },
          { label: 'Reuters via MyJoyOnline, Nigerian agency fines MultiChoice', href: 'https://www.myjoyonline.com/nigerian-agency-fines-multichoice-501340-for-data-privacy-breaches/' },
        ],
      },
      {
        heading: 'What Did MultiChoice Actually Do?',
        paragraphs: [
          "The NDPC says its investigation began in the second quarter of 2024. It was triggered by a suspected breach of subscribers' privacy rights and suspected illegal cross-border transfer of personal data. The Commission found two core problems.",
          "First, MultiChoice did not only handle data about its paying subscribers. The NDPC found it also violated the privacy rights of people connected to subscribers, who were not necessarily subscribers themselves. Picture a relative who lists you as next of kin on an account you never opened. Or think of sharing a streaming password with a flatmate, and the service starts building a profile on them, even though they never agreed to its terms.",
          "Second, the NDPC found that MultiChoice carried out illegal cross-border transfers of personal data relating to people in Nigeria.",
          "Section 25 of the Nigeria Data Protection Act 2023 says a company may only process personal data on a lawful basis, such as the person's consent, a contract with them, a legal duty, or the company's legitimate interests. Part VIII of the Act (Sections 41 to 43) sets the rules for sending personal data out of Nigeria. A company may do so when the receiving country or arrangement gives adequate protection. Without that, it needs one of the other grounds the Act lists, such as the person's informed consent to the transfer or a need to carry out a contract with that person. It must also keep a record of the basis it relied on.",
        ],
        links: [
          { label: 'The Nigeria Lawyer, NDPC says MultiChoice breached subscribers\' privacy', href: 'https://thenigerialawyer.com/unfair-and-disproportionate-ndpc-says-multichoice-breached-subscribers-privacy-imposes-₦766-2m-sanction/' },
          { label: 'Bizcommunity, Nigerian agency fines MultiChoice for data privacy breaches', href: 'https://www.bizcommunity.com/article/nigerian-agency-fines-multichoice-for-data-privacy-breaches-478429a' },
          { label: 'Nigeria Data Protection Act 2023, official Gazette copy (Nigerian Communications Commission)', href: 'https://ncc.gov.ng/media/801/view' },
        ],
      },
      {
        heading: 'Why the Fine Happened',
        paragraphs: [
          "The NDPC directed MultiChoice to take remedial measures. The Commission found the company's efforts unsatisfactory.",
          "The NDPC's statement, signed by Babatunde Bamigboye, its Head of Legal, Enforcement and Regulations, put it this way: \"For want of cooperation, the Commission has directed Multichoice to pay N766,242,500 for violating the Nigeria Data Protection Act.\"",
        ],
        links: [
          { label: 'Nairametrics, NDPC fines MultiChoice Nigeria', href: 'https://nairametrics.com/2025/07/06/ndpc-fines-multichoice-nigeria-n766-2-million-for-violating-ndp-act/' },
        ],
      },
      {
        heading: 'Why This Case Matters Beyond Nigeria',
        paragraphs: [
          "Why should someone in Texas or London care about a TV company in Lagos? Because this case raises a question that applies everywhere. Most privacy cases involve a company that broke trust with its own customers. Here, the regulator said the company mishandled data about people who were not its customers. What happens when you are in someone else's database, and you never signed up?",
          "MultiChoice is not the only company the NDPC has accused of this. In February 2025 the NDPC fined Meta $32.8 million. Premium Times reported that the Commission's allegations included processing data of people who were not Meta users, moving data out of Nigeria without authorisation, and failing to file a compliance audit report. Meta challenged the fine in court. In November 2025 the two sides settled out of court, and the Federal High Court in Abuja adopted the settlement as its judgment. In April 2026 Premium Times reported that under the deal the NDPC set aside its orders against Meta, and that Meta's only cost was covering Nigeria's legal fees.",
          "It also was not the NDPC's only fine. In August 2024 the NDPC fined Fidelity Bank ₦555.8 million for breaching customer data protection rules. Reports said that was about 0.1 per cent of the bank's annual gross revenue in 2023. The NDPC's head said at the time that its penalties range from ₦10 million up to two per cent of gross earnings for the previous year. Under the Nigeria Data Protection Act, the maximum penalty for data controllers and processors of major importance is the higher of ₦10 million or 2% of the previous year's annual gross revenue.",
          "Privacy is no longer only about what you share online. It is also about the digital trail other people leave for you: a friend, a family member, or a subscriber who put your number down as a next of kin.",
        ],
        links: [
          { label: 'Premium Times, Meta settles $32.8 million fine dispute with Nigerian government out of court', href: 'https://www.premiumtimesng.com/news/headlines/832580-32-8-million-fine-dispute-meta-settles-with-nigerian-govt-out-of-court.html' },
          { label: "Premium Times, Inside Nigeria's deal to write off $32.8 million fine against Meta", href: 'https://www.premiumtimesng.com/news/headlines/873350-exclusive-inside-nigerias-deal-to-write-off-32-8-million-fine-against-meta.html' },
          { label: 'The Nigeria Lawyer, NDPC fines Fidelity Bank ₦555.8m', href: 'https://thenigerialawyer.com/ndpc-fines-fidelity-bank-n555-8m-payable-within-14-days-for-breaching-customer-data-protection/' },
          { label: "Future of Privacy Forum, Nigeria's new Data Protection Act explained", href: 'https://fpf.org/blog/nigerias-new-data-protection-act-explained/' },
        ],
      },
    ],
    sources: [
      { label: 'Nairametrics, NDPC fines MultiChoice Nigeria', href: 'https://nairametrics.com/2025/07/06/ndpc-fines-multichoice-nigeria-n766-2-million-for-violating-ndp-act/' },
      { label: 'The Nigeria Lawyer, NDPC says MultiChoice breached subscribers\' privacy', href: 'https://thenigerialawyer.com/unfair-and-disproportionate-ndpc-says-multichoice-breached-subscribers-privacy-imposes-₦766-2m-sanction/' },
      { label: 'Reuters via MyJoyOnline, Nigerian agency fines MultiChoice', href: 'https://www.myjoyonline.com/nigerian-agency-fines-multichoice-501340-for-data-privacy-breaches/' },
      { label: 'Bizcommunity, Nigerian agency fines MultiChoice for data privacy breaches', href: 'https://www.bizcommunity.com/article/nigerian-agency-fines-multichoice-for-data-privacy-breaches-478429a' },
      { label: 'The Nigeria Lawyer, NDPC fines Fidelity Bank ₦555.8m', href: 'https://thenigerialawyer.com/ndpc-fines-fidelity-bank-n555-8m-payable-within-14-days-for-breaching-customer-data-protection/' },
      { label: "Future of Privacy Forum, Nigeria's new Data Protection Act explained", href: 'https://fpf.org/blog/nigerias-new-data-protection-act-explained/' },
      { label: 'Nigeria Data Protection Act 2023, official Gazette copy (Nigerian Communications Commission)', href: 'https://ncc.gov.ng/media/801/view' },
      { label: 'Premium Times, Meta settles $32.8 million fine dispute with Nigerian government out of court', href: 'https://www.premiumtimesng.com/news/headlines/832580-32-8-million-fine-dispute-meta-settles-with-nigerian-govt-out-of-court.html' },
      { label: "Premium Times, Inside Nigeria's deal to write off $32.8 million fine against Meta", href: 'https://www.premiumtimesng.com/news/headlines/873350-exclusive-inside-nigerias-deal-to-write-off-32-8-million-fine-against-meta.html' },
    ],
  },
  {
    slug: 'privacy-digest-2026-11',
    title: "Delaware's Privacy Overhaul: What HB 380 Means for Consumers and Businesses",
    type: 'Research Brief',
    date: '2026-11-23',
    author: 'Nicholas Davis',
    summary:
      'Delaware signed HB 380 on September 2, 2026. Starting January 1, 2027 it covers more businesses, adds rules for sharing data with third parties, and expands protections for sensitive data and automated decisions.',
    sections: [
      {
        heading: "Delaware's Expansion of Consumer Privacy Coverage",
        paragraphs: [
          "On September 2, 2026, Delaware Governor Matt Meyer signed House Bill 380 (HB 380) into law. The bill substantially amends the state's existing data privacy law, the Delaware Personal Data Privacy Act (DPDPA). The DPDPA was enacted on September 11, 2023, and took effect on January 1, 2025. It gave Delaware residents the right to access, correct, and delete their personal information, and the ability to opt out of certain data sales and targeted advertising. However, the DPDPA applied only to organizations that process the personal information of at least 35,000 Delaware consumers each year. Smaller organizations stayed outside the law, even when they collected, processed, or sold consumers' personal information. That left a gap in coverage and limited residents' ability to use the protections the law gave them.",
          "HB 380 addresses this gap by expanding the DPDPA's scope beginning January 1, 2027. It lowers the threshold from 35,000 consumers to 10,000, a decrease of approximately 71%. It also lowers the threshold for organizations that earn more than 20% of their gross revenue from selling personal data, from 10,000 consumers to 5,000.",
          "These changes matter because of Delaware's relatively small population. Lowering the number of consumers an organization must process before the DPDPA applies extends the privacy framework to smaller businesses that may not have qualified before. This is especially true for online businesses, which can collect and process the personal information of Delaware residents without a physical presence in the state. Businesses outside Delaware may now be covered by the DPDPA. For Delaware residents, the lower threshold means more organizations are subject to the rights to request access, request deletion, and opt out of certain data processing.",
        ],
        links: [
          { label: 'Delaware Governor, signed legislation listing for HB 380', href: 'https://governor.delaware.gov/?p=25979' },
          { label: 'IAPP, Delaware enacts HB 380', href: 'https://iapp.org/news/a/delaware-enacts-hb-380-key-updates-to-the-delaware-personal-data-privacy-act' },
        ],
      },
      {
        heading: 'Strengthening Third-Party Accountability and Data Sharing Protections',
        paragraphs: [
          'HB 380 also adds new requirements for how covered organizations share consumers\' personal information with third parties. Under the original DPDPA, a data controller (an organization that decides how and why personal information is processed) had to set up contractual safeguards with data processors (organizations that handle information on another organization\'s behalf). The original law had no matching contract or due diligence requirements for disclosures to independent third parties. That meant personal information collected by one organization could be passed to a third party for a wide range of commercial or analytical purposes.',
          'To close this gap, HB 380 requires data controllers to have binding contracts with third parties that receive consumers\' personal information. These contracts must state the purposes for which the information may be used, require the recipient to follow applicable privacy protections, and give the controller a way to address unauthorized uses. HB 380 also adds mandatory due diligence. Controllers must evaluate a third party\'s privacy policies and its technical and organizational safeguards. At a minimum, this review must include questionnaires and a review of relevant documents, with scrutiny that matches the sensitivity of the information being shared.',
          'The bill also places direct obligations on third parties. Under the new section 12D-107A of the Delaware Code, a third party may not process personal information without a contract that meets the DPDPA\'s requirements. HB 380 also builds on the DPDPA\'s existing liability protection for organizations that disclose personal information, by requiring reasonable due diligence and oversight of whether recipients keep their contract obligations.',
          'For Delaware residents, these provisions mean their personal information stays subject to privacy protections after it moves from the original organization to an outside party. The bill extends accountability beyond the point of collection and across later data-sharing relationships.',
        ],
        links: [
          { label: 'WilmerHale, new requirements for sensitive data and third-party contracts', href: 'https://www.wilmerhale.com/en/insights/blogs/wilmerhale-privacy-and-cybersecurity-law/20261006-delaware-adds-new-requirements-for-sensitive-data-third-party-contracts' },
          { label: 'ZwillGen, new third-party due diligence requirements', href: 'https://www.zwillgen.com/privacy/delaware-expands-privacy-law-new-third-party-due-diligence-requirements/' },
        ],
      },
      {
        heading: 'Expanding Sensitive Data Protections and Automated Decision-Making Safeguards',
        paragraphs: [
          'HB 380 also adds protections for sensitive information. Under the original DPDPA, sensitive information included racial or ethnic origin, health conditions, biometric information, and precise geolocation data. HB 380 broadens the definition to include neural data, government-issued identification numbers, certain financial account credentials, and inferences that reveal sensitive personal characteristics.',
          'The bill also tightens the rules for processing and selling sensitive information. The original DPDPA required consent before processing sensitive personal information. HB 380 adds that the processing must be reasonably necessary and proportionate to its disclosed purposes. Organizations may not sell sensitive personal information unless the disclosure is strictly necessary to provide or maintain a product the consumer asked for. Even then, the organization must give the consumer advance notice that names the specific sensitive information being sold and its recipients. It must also get the consumer\'s express consent before the transfer and keep a record of that consent for at least five years.',
          'HB 380 also strengthens safeguards around automated decision-making and profiling. The original DPDPA let consumers opt out of profiling used in solely automated decisions that produce legal or similarly significant effects. HB 380 broadens this to profiling used in automated decisions more generally, including decisions about employment, housing, insurance, and financial services. It also lowers the threshold for certain mandatory data protection assessments from 100,000 consumers to 50,000, so more organizations must assess the risks of certain profiling and automated decisions.',
          'These changes come as automated technologies play a larger role in decisions that affect everyday life. By widening residents\' ability to opt out of certain profiling and requiring more organizations to assess the risks of consequential automated decisions, HB 380 adds safeguards against the misuse of personal information.',
        ],
        links: [
          { label: 'Future of Privacy Forum, updating the Delaware Personal Data Privacy Act', href: 'https://fpf.org/blog/updating-the-delaware-personal-data-privacy-act-the-first-state-becomes-the-latest-to-get-a-privacy-refresh/' },
          { label: 'OneTrust, what changes under the DPDPA in 2027', href: 'https://www.onetrust.com/blog/delaware-hb-380-amendments-what-changes-under-the-dpdpa-in-2027/' },
        ],
      },
    ],
    sources: [
      { label: 'Delaware Governor, signed legislation listing for HB 380', href: 'https://governor.delaware.gov/?p=25979' },
      { label: 'IAPP, Delaware enacts HB 380', href: 'https://iapp.org/news/a/delaware-enacts-hb-380-key-updates-to-the-delaware-personal-data-privacy-act' },
      { label: 'Future of Privacy Forum, updating the Delaware Personal Data Privacy Act', href: 'https://fpf.org/blog/updating-the-delaware-personal-data-privacy-act-the-first-state-becomes-the-latest-to-get-a-privacy-refresh/' },
      { label: 'WilmerHale, Delaware adds new requirements for sensitive data and third-party contracts', href: 'https://www.wilmerhale.com/en/insights/blogs/wilmerhale-privacy-and-cybersecurity-law/20261006-delaware-adds-new-requirements-for-sensitive-data-third-party-contracts' },
      { label: 'ZwillGen, Delaware expands privacy law with new third-party due diligence requirements', href: 'https://www.zwillgen.com/privacy/delaware-expands-privacy-law-new-third-party-due-diligence-requirements/' },
      { label: 'OneTrust, Delaware HB 380 amendments', href: 'https://www.onetrust.com/blog/delaware-hb-380-amendments-what-changes-under-the-dpdpa-in-2027/' },
    ],
  },
  {
    slug: 'privacy-digest-2026-10',
    title: 'Privacy Digest, October 2026: Connecticut Expansion, Massachusetts Bill, California AI Laws',
    type: 'Privacy Digest',
    date: '2026-10-19',
    author: 'Nicholas Davis',
    summary:
      'Connecticut expands its privacy law as of October 1, Massachusetts lawmakers keep negotiating, and California acts on AI auditing, workplace surveillance, and AI-generated performers in ads.',
    sections: [
      {
        heading: 'Overview',
        paragraphs: [
          "This edition looks at state-level developments in consumer privacy, artificial intelligence, automated decision-making, and data governance. It covers measures that took effect or advanced in September and early October 2026. Items were chosen for their relevance to ODIPA's core values of individual privacy rights, organizational responsibility, and emerging uses of personal data.",
        ],
      },
      {
        heading: 'Most Pressing. Connecticut Expands Data Privacy Protections as of October 1',
        paragraphs: [
          "Connecticut's Public Act 26-64 took effect on October 1, 2026, and it significantly expands the Connecticut Data Privacy Act (CTDPA). Governor Ned Lamont signed the act on May 27, 2026. It builds on a separate round of CTDPA amendments that took effect on July 1, 2026. The new act focuses on high-stakes uses of personal information, including location tracking, facial recognition, automated employment decisions, consumer profiling, data brokerage, surveillance pricing, and genetic testing.",
          'The act places stronger limits on surveillance-related data. Covered businesses are generally barred from selling, sharing, transferring, or giving access to precise geolocation data, which the CTDPA defines as information that can locate a person within 1,750 feet. That data can reveal visits to health clinics, religious institutions, political demonstrations, and shelters. Businesses that use facial recognition for security or fraud prevention must now post notice at public entrances and link to a policy that includes contact information for the Connecticut Attorney General. They must also keep their facial recognition databases themselves rather than with outside vendors. Databases may still serve purposes such as preventing fraud, identity theft, and security incidents.',
          'Connecticut is also strengthening consumer rights over profiles built from personal information. The act narrows what counts as "publicly available" information, recognizing that data does not lose all privacy protection just because it appears in a public source or online. Consumers can ask a business to delete certain publicly available information when the business combines it with other data to build a consumer profile.',
          'The act gives people new rights when automated profiling is used to deny them an employment opportunity. When an organization makes such a decision, it must tell the applicant if the automated system relied on personal data supplied by a third party. The applicant can then correct inaccurate information and ask the organization to reconsider its decision using the corrected data. These protections matter more as employers lean on automated résumé screeners, candidate-ranking systems, and background-data services.',
          'The act also creates new rules for data brokers. Beginning January 1, 2027, businesses that sell or license brokered personal data in Connecticut generally must register with the Department of Consumer Protection. By July 1, 2028, the department must set up a central system where residents can send one free request asking every registered data broker to delete their personal information. Brokers must check that system at least every 45 days, and they must take part in it beginning October 1, 2028. Residents no longer have to find and contact each broker one by one.',
          'Finally, the act adds surveillance pricing rules, including disclosure duties, and new rules for companies that sell direct-to-consumer genetic tests.',
          'Together, these changes extend Connecticut\'s protections beyond basic rights to access and delete personal information. They respond to how location tracking, automated decisions, facial recognition, and profiling can affect jobs, personal safety, freedom of movement, and participation in public life.',
        ],
        links: [
          {
            label: 'Proskauer overview of Connecticut Public Act 26-64',
            href: 'https://privacylaw.proskauer.com/2026/06/articles/data-privacy-laws/from-data-brokers-to-dna-connecticut-enacts-sweeping-privacy-amendments/',
          },
        ],
      },
      {
        heading: 'Massachusetts Data Privacy Bill Remains in Conference Committee',
        paragraphs: [
          'Massachusetts lawmakers are still negotiating the final terms of a comprehensive state privacy law. The Senate passed S.2619, the Massachusetts Data Privacy Act, in September 2025. On June 4, 2026, the House unanimously passed H.5479, a substantially revised version of the Senate bill. Because the two chambers passed very different versions, a six-member conference committee must now agree on a compromise before both chambers vote again.',
          "The first major disagreement is how to treat sensitive personal data. Both versions cover information such as precise geolocation, biometric and genetic data, health information, and data that may reveal immigration status, religion, sexual orientation, gender identity, or reproductive and sexual health. The Senate version bans the sale of all sensitive data. The House version bans only the sale of precise geolocation data and allows other sensitive data to be sold with the consumer's affirmative consent.",
          'The second is enforcement. The Senate version gives enforcement authority to the Massachusetts Attorney General and includes a 60-day period to fix certain violations. The House version removes that period entirely and lets consumers bring certain civil claims against "large data holders," generally organizations that process the personal data of more than two million consumers or the sensitive data of more than 200,000 consumers. The Attorney General could still enforce the bill against all covered organizations. Both versions allow civil penalties of up to $5,000 per violation, but the House approach could add real accountability for the largest organizations.',
          "The third is who must comply. Under the Senate version, the law applies to organizations that process the data of at least 60,000 consumers, or at least 20,000 consumers while earning 20 percent of revenue from selling personal data, or that handle reproductive or sexual health information. Under the House version, it applies to organizations that process the data of at least 100,000 consumers, earn at least $100,000 from selling personal data, or collect or process any sensitive data. Neither version gives nonprofits a blanket exemption. Both exempt insurance fraud detection nonprofits, and the House version also exempts educational nonprofits. Nonprofits that keep donor records, provide health or social services, or collect immigration-related information could still be covered once the final text is set.",
          'Despite these differences, the two versions agree on many core protections. Residents would have the right to access, correct, and delete their personal information and to get a copy of certain data held about them. They could opt out of targeted advertising, the sale of personal data, and certain profiling used for consequential decisions. Covered organizations would have to offer an appeals process when a request is denied and complete data protection assessments for higher-risk processing.',
        ],
        links: [
          { label: 'S.2619, Senate version', href: 'https://malegislature.gov/bills/194/s2619' },
          { label: 'H.5479, House version', href: 'https://malegislature.gov/bills/194/h5479' },
        ],
      },
      {
        heading: 'Passed in September. Workplace Neural Data Ban, California AB 1883',
        paragraphs: [
          "On September 30, 2026, Governor Gavin Newsom signed Assembly Bill (AB) 1883, which bars California employers from using AI-powered workplace surveillance tools to recognize, infer, or predict workers' emotional states. It also bars employers from collecting neural data, meaning information generated by measuring activity in the central or peripheral nervous system. Limited exceptions apply, including workplace safety and national security and defense work. Violations carry civil penalties of up to $500 each, enforced by the state labor commissioner and public prosecutors.",
          'The privacy stakes are high. The law extends privacy protection into the workplace and sets limits on brain-monitoring technology before it becomes widely used. It takes effect January 1, 2027.',
          'Newsom signed two related workplace AI bills around the same time. SB 947 covers AI-assisted discipline and termination, and SB 951 adds disclosure duties when AI adoption triggers layoff notices under the Cal/WARN Act.',
        ],
        links: [
          {
            label: 'Paul Hastings client alert on AB 1883',
            href: 'https://www.paulhastings.com/insights/client-alerts/gov-gavin-newsom-signs-new-ai-laws-affecting-california-employers',
          },
        ],
      },
      {
        heading: 'AI Auditor Registry, California AB 1405',
        paragraphs: [
          'Governor Newsom signed Assembly Bill (AB) 1405 on September 9, 2026. The law creates a state registry for independent auditors who assess AI systems for compliance with California law. Registered auditors must disclose their qualifications, services, and audit methods, and they must meet standards for competence and independence. Audit reports must record their scope and findings, the law protects confidential information and whistleblowers, and auditors must keep audit records for at least ten years. AB 1405 does not require any AI developer to be audited. It sets rules for who may do the work.',
          'For privacy, the bill aims to make third-party AI audits more credible by reducing conflicts of interest. It also gives regulators and the public a clearer view of who is evaluating AI systems that may process personal data or influence consequential decisions.',
          'The law takes effect January 1, 2027. Its main requirements begin January 1, 2029, the date by which the Government Operations Agency must have the registry in place and auditors must register before offering, selling, or conducting covered AI audits. A same-day executive order from Governor Newsom (Executive Order N-9-26) moved some implementation deadlines up by about a year, so the registry is expected to open earlier than 2029.',
        ],
        links: [
          {
            label: "Governor's announcement",
            href: 'https://www.gov.ca.gov/2026/09/09/governor-newsom-signs-first-in-the-nation-ai-safeguards-to-protect-californians-calls-on-the-federal-government-to-do-its-part/',
          },
        ],
      },
      {
        heading: 'Independent Verification Organizations, California SB 813',
        paragraphs: [
          'Governor Newsom signed Senate Bill (SB) 813 on September 9, 2026. The law directs the Government Operations Agency to create a framework for designating independent verification organizations (IVOs), outside groups with the independence and expertise to assess the risks of AI systems and models. Organizations that apply must disclose their qualifications, proposed benchmarks, metrics, evaluation methods, and technologies, along with any information needed to judge conflicts of interest and independence. Designated IVOs must file annual reports that summarize their standards and methods and report any changes to their application information, governance policies, or funding sources.',
          "SB 813 is voluntary. No California law requires AI developers to use an IVO. It covers similar ground to AB 1405, but it focuses more on an organization's ability to carry out specialized AI safety and risk assessments, and organizations may pursue both. Together, the two laws build the base for credible third-party review, which reduces reliance on developers' own assessments of their systems.",
          'The law takes effect January 1, 2027. The statute sets January 1, 2028 as the date for the state\'s finished framework, although the same executive order that touched AB 1405 moved some deadlines up.',
        ],
        links: [
          {
            label: "Governor's announcement",
            href: 'https://www.gov.ca.gov/2026/09/09/governor-newsom-signs-first-in-the-nation-ai-safeguards-to-protect-californians-calls-on-the-federal-government-to-do-its-part/',
          },
        ],
      },
      {
        heading: 'The "Synthetic Performer Law," California SB 1050',
        paragraphs: [
          'Governor Newsom signed Senate Bill (SB) 1050 on September 16, 2026. The law requires a clear and conspicuous disclosure when an audio, video, or audiovisual advertisement prominently features a "synthetic performer." A synthetic performer is a realistic, human-like figure, voice, or representation made wholly or partly with generative AI that does not depict an identifiable real person. A performer counts as prominent when, for example, it demonstrates the product, voices the message, or reacts to it. Wording substantially similar to "this performance features a synthetic performer" or "no human performer is depicted" satisfies the rule.',
          "The law has exceptions. It does not cover AI used only for translation or accessibility, or ads for expressive works such as films, television, and games when the performer is used consistently with the work. A violation is treated as false advertising and can be enforced under California's Unfair Competition Law. If a court finds an ad violates the law, the advertising medium must remove it or stop distributing it as soon as commercially reasonable and technically feasible. California is the second state after New York to adopt a disclosure rule like this. The law takes effect January 1, 2027.",
        ],
        links: [
          {
            label: 'Skadden analysis of SB 1050',
            href: 'https://www.skadden.com/insights/publications/2026/10/california-joins-new-york-in-regulating-ai',
          },
        ],
      },
    ],
    sources: [
      { label: 'Proskauer, Connecticut SB 4 overview', href: 'https://privacylaw.proskauer.com/2026/06/articles/data-privacy-laws/from-data-brokers-to-dna-connecticut-enacts-sweeping-privacy-amendments/' },
      { label: 'Fox Rothschild, Connecticut data broker law', href: 'https://dataprivacy.foxrothschild.com/2026/06/articles/general-privacy-data-security-news-developments/connecticuts-new-data-broker-law-sb-4-what-businesses-need-to-know/' },
      { label: 'DataGrail, Connecticut expands data broker law', href: 'https://www.datagrail.io/blog/regulations/connecticut-expands-data-broker-law-what-you-need-to-know/' },
      { label: 'TrueVault, Connecticut privacy update', href: 'https://www.truevault.com/learn/connecticut-just-updated-its-privacy-law-again' },
      { label: 'Future of Privacy Forum, Connecticut annual privacy update', href: 'https://fpf.org/blog/third-times-the-charm-connecticut-enacts-annual-privacy-update/' },
      { label: 'Foley Hoag, Massachusetts House and Senate bills compared', href: 'https://foleyhoag.com/news-and-insights/blogs/state-ag-insights/2026/june/one-step-closer-to-a-massachusetts-data-privacy-law-comparing-the-current-house-and-senate-bills/' },
      { label: 'Massachusetts Legislature, S.2619', href: 'https://malegislature.gov/bills/194/s2619' },
      { label: 'Bloomberg Law, California AB 1883', href: 'https://news.bgov.com/daily-labor-report/newsom-signs-ban-on-using-ai-to-monitor-worker-brain-activity' },
      { label: 'Paul Hastings, California workplace AI laws', href: 'https://www.paulhastings.com/insights/client-alerts/gov-gavin-newsom-signs-new-ai-laws-affecting-california-employers' },
      { label: 'Morgan Lewis, California employer AI laws', href: 'https://www.morganlewis.com/pubs/2026/10/california-enacts-new-laws-governing-employer-use-of-ai' },
      { label: 'Crowell, California AI auditor framework', href: 'https://www.crowell.com/en/insights/client-alerts/california-establishes-first-in-the-nation-framework-for-verifying-independent-ai-auditors' },
      { label: 'Akin, SB 813 and AB 1405', href: 'https://www.akingump.com/en/insights/ai-law-and-regulation-tracker/california-enacts-ai-auditor-registry-and-independent-verification-framework-sb-813-and-ab-1405' },
      { label: 'Skadden, California synthetic performer law', href: 'https://www.skadden.com/insights/publications/2026/10/california-joins-new-york-in-regulating-ai' },
    ],
  },
]

export function getRelease(slug: string): ResearchRelease | undefined {
  return releases.find((r) => r.slug === slug)
}

export function sortedReleases(): ResearchRelease[] {
  return [...releases].sort((a, b) => b.date.localeCompare(a.date))
}
