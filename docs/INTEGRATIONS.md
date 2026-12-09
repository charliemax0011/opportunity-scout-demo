# Integration inventory and research

Reviewed 9 November 2026. Tool permissions, provider connections, Sites eligibility, and independent server API credentials are separate. A successful Work probe does not authorize deployment to call the same connector. This Site has no third-party Work connector declarations. Sites eligibility could not be confirmed for those connectors from the available discovery surface.

| Plugin | Connected | Capability | Work access | Sites access | Backend access | Credentials needed | Cost | Recommendation |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| GitHub | Repo read/write observed | Code and public issues | Verified repo read and branch creation | Not declared | Public REST or scoped GitHub credential | Optional token for public search quota | Public REST rate limits | Use for repo and narrowly scoped bounty queries |
| Composio | Toolkit discovery verified | Hosted tools, OAuth, MCP | Active Apify, Firecrawl and Exa toolkits reported | Not declared | Separate project key and connected accounts | User OAuth or provider credentials | Composio and provider charges may apply | Use Work research selectively |
| Firecrawl | Balance endpoint succeeded | Search, scrape, crawl, extract | Available | No Work binding | Direct API optional | Server key, explicit approval and host allowlist | Basic scrape 1 credit; Search 2 per 10 results | Use Work on demand or the bounded company-page action |
| Exa | Active via Composio | Search and page retrieval | Tool available | Not declared | Independent API | Exa API key for backend | Provider pricing | Research in Work when useful |
| Remote Jobs | Search returned two results | Specialist front/back-end and Java boards | Verified read | Not declared | External reuse terms unverified | Work connection or provider agreement | No backend quote verified | Secondary Work evidence |
| Jobs by Workable | Tool exposed | Public job search, role and contract filters | Read tool present | Not declared | Employer-specific official access where authorized | Provider authorization where applicable | Depends on access | Research only until date metadata is verified |
| Worldwide Remote Job Search | Search returned seven results | Worldwide vacancy search | Verified read | Not declared | Independent API unverified | Work access | No backend quote verified | Work enrichment; relative dates are not strict dates |
| Supabase | Native read accessible; Composio disconnected | Postgres and storage | Native access surface | Not declared | Separate service credentials | Supabase project credentials | Plan dependent | Keep D1 |
| Vercel | Native team-list probe accepted | Deploy and logs | Native access surface | No binding used | Separate deployment account | Vercel authorization | Plan dependent | Optional future frontend/worker comparison |
| Google Drive | Permission metadata visible | Files and Workspace exports | Permission exists; files not inspected | Not declared | Google OAuth | Scoped authorization | Workspace/API quotas | Exports already work without it |
| Google Sheets | Separate plugin not installed | Tabular export | No standalone connection verified | Not declared | Google Sheets API or Drive plugin | Scoped OAuth | Quotas apply | CSV first |
| Automations | Permission metadata visible | Scheduled Work tasks | Tool surface available | Separate trigger would be required | Node interval worker available | App bearer for external ticks | Plan limits | Leave schedules disabled |

## ChatGPT, Work and Codex

- The Sites gate supplies identity. The separate [ChatGPT plan usage preview](https://developers.openai.com/siwc/token-sharing-open-source) describes consented OAuth scopes for eligible clients and loopback registration. [Preview limitations](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations) and the [Codex app-server](https://developers.openai.com/siwc/token-sharing-open-source/codex-app-server) describe client requirements. The existing Site identity configuration exposes no such consented inference token.
- [OpenAI API billing](https://help.openai.com/en/articles/9039756-managing-billing-for-chatgpt-and-the-api-platform) is separate. [Work and Codex](https://help.openai.com/en/articles/20001275-chatgpt-work-and-codex) use eligible account allowances within those products. [Workspace Agents](https://developers.openai.com/workspace-agents) can receive asynchronous API triggers for published agents in an eligible, configured workspace. That setup was not established here.
- Implemented the supported Site-hosted private MCP direction, from Work to the owner's Site. It can list the shortlist and prepare a selected research packet. Work can also use the same packet via copy and paste. The validated import attaches research to the same opportunity. No model or automated consumer chat is called by Run Scan.

## Public sources and setup

| Source | Setup | Dates, coverage and limits |
| --- | --- | --- |
| [We Work Remotely](https://weworkremotely.com/remote-job-rss-feed) | Enable in Sources | Recent RSS, original `pubDate`. Bounded category fallback when main feed fails. |
| [Hacker News](https://hn.algolia.com/api) | Enable in Sources | Creation timestamp, indexing lag and bounded hiring-thread queries. |
| [GitHub Issues](https://docs.github.com/en/rest/search) | Enable; optional `GITHUB_SEARCH_TOKEN` | `created_at`; bounty-labelled issues and optional narrow paid-work query. Index and shared quotas may fail. |
| [Freelancer](https://developers.freelancer.com/) | Enable in Sources | Active project API returned without credentials during testing. `time_submitted` is original unless a repost is indicated. Budgets come from explicit project fields. |
| [Himalayas](https://himalayas.app/docs/remote-jobs-api) | Enable; optional free `HIMALAYAS_API_KEY` | Explicit epoch publication. Daily browse refresh and narrower contract search. Shared anonymous quota. |
| [Remotive](https://remotive.com/remote-jobs/api) | Enable in Sources | Public API is delayed by 24 hours. The tested payload omitted timezone, so those rows stay unverified. Preserve attribution. |
| [Jobicy](https://jobicy.com/jobs-rss-feed) | Enable in Sources | Explicit timezone-bearing dates where provided. Delayed feed, one request and cache hint. |
| [Greenhouse](https://developers.greenhouse.io/job-board.html) | Enter up to three employer board tokens, save and test | Updated-at is not original. Large boards use a capped public detail fallback. |
| [Lever](https://github.com/lever/postings-api) | Enter up to three site slugs, prefix EU ones with `eu:` | Company-specific public listings; original date normally absent. |
| [Ashby](https://developers.ashbyhq.com/docs/public-job-posting-api) | Enter up to three employer slugs | Last-published date is not treated as original. Listed postings only. |
| [Apify Job Listings](https://docs.apify.com/api/v2/dataset-items-get) | Set the read-scoped secret, dataset or task ID, and approved hosts below | Up to 50 items, with original publication from `datePosted` or `originalPublishedAt`. |

For each employer adapter, take the slug from a known public employer board, enable it, save and choose **Test connection**. Tests report retrieved records and provider errors. They do not add opportunities. There is no cross-company ATS search.

## Provider research and approval gates

**Composio.** [Connected accounts](https://docs.composio.dev/reference/api-reference/connected-accounts) link provider auth to a specific user. [Managed authentication](https://docs.composio.dev/docs/authentication/managed-auth-for-custom-tools) describes separate backend credentials and scoped proxy access. Discovery surfaced Firecrawl Search, Scrape and Agent, Exa Search, Apify Upwork and multi-board job searches, Apify run/dataset reads, and Supabase database operations. GitHub source control uses the already authorized native plugin. Composio's GitHub connection was not established for this project. Using Work-native research and direct public APIs avoids copying session tokens or adding a second credential store. For a future backend, create a scoped Composio project key and authenticate each approved provider via Connect Link; scope tools to read-only, confirm billing and validate original dates.

**Apify.** The optional adapter reads an existing [dataset](https://docs.apify.com/api/v2/dataset-items-get) or resolves the [latest successful Actor task run](https://docs.apify.com/api/v2/actor-task-runs-last-get) and reads its dataset. Actor compute, event, result, rental and proxy costs vary by [plan and Actor](https://apify.com/pricing). Marketplace availability and ratings are insufficient to establish source permission, date accuracy or production data quality. Configure and run only an Actor that is authorized for the selected job source. Manage optional task runs and schedules in Apify after reviewing costs.

1. In Apify Console, identify an approved dataset or a saved Actor task that has completed successfully. Confirm that sample rows include an original HTTPS listing link (`originalUrl`, `jobUrl` or `url`), title, description, and where available company, employment type, location and an original `datePosted` or `originalPublishedAt`. Collection and update timestamps do not qualify as publication dates.
2. Set `APIFY_API_TOKEN` as a secret in the private Site runtime (or in the server-only self-hosted environment). Use a token scoped to reading the configured dataset and task, where available. Rotate any token shared in chat.
3. Set `APIFY_DATASET_ID` or `APIFY_TASK_ID`, and set `APIFY_ALLOWED_HOSTS` to the exact comma-separated hostnames of approved original listing links. If both IDs are present, the task wins. Deploy the Site with the updated environment revision.
4. In **Sources**, select **Apify Job Listings**, save the setting and tap **Test connection**. After a successful retrieval, select it in a Targeted or Comprehensive scan. Opportunity Scout only reads the stored data and caps each retrieval at 50 items. Freshness depends on the upstream task or dataset.

**Firecrawl.** The [API docs](https://docs.firecrawl.dev/) cover Search, Scrape, Crawl and extraction. [Pricing](https://www.firecrawl.dev/pricing) lists per-request credits and plan limits. Only optional one-page company evidence is implemented, using basic proxy, no PDF parsing, exact approved HTTPS hosts, no arbitrary URL input, and at most one request per opportunity and five per UTC day. To enable, obtain an API key in your Firecrawl dashboard, confirm credit use and pay-as-you-go settings, then set `FIRECRAWL_API_KEY` as a secret, `FIRECRAWL_APPROVED=true` and `FIRECRAWL_ALLOWED_HOSTS` to a comma-separated list of authorized public company hosts. The button remains absent without configuration. Search discovery can be evaluated later with a short approved domain list, original-date checks and budget caps. A scrape or search timestamp never proves original publication.

## Coverage roadmap

1. Add more reviewed employer board slugs and obtain official access for [Upwork](https://www.upwork.com/developer/), verified licensed job feeds and a maintained approved-source Apify Actor only if needed.
2. Apply for [Reddit Data API approval](https://support.reddithelp.com/hc/en-us/articles/16471395473812-Moderation-Bots-Tooling) and opt-in Discord community access. Evaluate X API and paid search only under an approved budget.
3. [LinkedIn](https://learn.microsoft.com/en-us/linkedin/talent/job-postings/api/overview), [Indeed](https://docs.indeed.com/api-guides) and [ZipRecruiter](https://www.ziprecruiter.com/partner/documentation/job-api/) advertise publisher/partner workflows, which do not establish permission for universal job search. Glassdoor, Monster, Dice, SimplyHired, Wellfound and Jobberman remain blocked until legitimate retrieval is verified.
4. Contra, Guru, PeoplePerHour, Workana, Malt, Toptal and Fiverr have no verified authorized buyer-project feed for this app. Verify direct or licensed access before implementing. **CWINE** remains unidentified. [Twine](https://help.twine.net/en/article/freelancer-faqs-o0svp6/) is a plausible spelling but not a confirmed match.
5. If frequent runs outgrow the Sites Worker window, deploy the included Node worker with a persistent volume or use authorized recurring ticks. Prefer improving match quality and provenance before paying for wider coverage.
