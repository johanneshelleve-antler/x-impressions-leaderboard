// SAMPLE DATA — invented numbers, for previewing the layout only.
// Preview it by pointing index.html's data script at this file:
//   <script src="/data.sample.js"></script>   (instead of "/api/data")
window.LEADERBOARD_DATA = {
  "updated": "2026-08-13T06:00:00.000Z",
  "windowDays": 30,
  "notes": ["This is data.sample.js — the numbers are fake."],
  "teams": {
    "avei": { "name": "Avei.ai", "logo": "/logos/avei.png" },
    "stratson": { "name": "Stratson Inc.", "logo": "/logos/stratson.png" },
    "drippa": { "name": "Drippa", "logo": "/logos/drippa.png" }
  },
  "entries": [
    {
      "handle": "sample_one", "name": "Sample One", "team": "stratson",
      "platform": "x", "url": "https://x.com/sample_one", "avatar": null,
      "followers": 2140, "impressions": 412600, "posts": 24,
      "streak": 9, "bestStreak": 12,
      "history": [
        { "date": "2026-08-09", "impressions": 188400, "posts": 15 },
        { "date": "2026-08-10", "impressions": 246900, "posts": 19 },
        { "date": "2026-08-11", "impressions": 301500, "posts": 21 },
        { "date": "2026-08-12", "impressions": 355200, "posts": 22 },
        { "date": "2026-08-13", "impressions": 412600, "posts": 24 }
      ]
    },
    {
      "handle": "sample_two", "name": "Sample Two", "team": "stratson",
      "platform": "x", "url": "https://x.com/sample_two", "avatar": null,
      "followers": 980, "impressions": 96400, "posts": 11,
      "streak": 0, "bestStreak": 4,
      "history": [
        { "date": "2026-08-11", "impressions": 71200, "posts": 8 },
        { "date": "2026-08-12", "impressions": 88100, "posts": 10 },
        { "date": "2026-08-13", "impressions": 96400, "posts": 11 }
      ]
    },
    {
      "handle": "sample_three", "name": "Sample Three", "team": "avei",
      "platform": "x", "url": "https://x.com/sample_three", "avatar": null,
      "followers": 1510, "impressions": 154900, "posts": 18,
      "streak": 3, "bestStreak": 6,
      "history": [
        { "date": "2026-08-10", "impressions": 96000, "posts": 12 },
        { "date": "2026-08-11", "impressions": 118500, "posts": 14 },
        { "date": "2026-08-12", "impressions": 141000, "posts": 17 },
        { "date": "2026-08-13", "impressions": 154900, "posts": 18 }
      ]
    },
    {
      "handle": "sample_four", "name": "Sample Four", "team": "drippa",
      "platform": "x", "url": "https://x.com/sample_four", "avatar": null,
      "followers": 640, "impressions": 61200, "posts": 25,
      "streak": 14, "bestStreak": 14,
      "history": [
        { "date": "2026-08-12", "impressions": 54800, "posts": 23 },
        { "date": "2026-08-13", "impressions": 61200, "posts": 25 }
      ]
    }
  ]
};
