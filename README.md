# Cuneiform Capitalism

[![Play the Game](https://img.shields.io/badge/Play-Live_Game-blue?style=for-the-badge)](https://financeprofessormckee.github.io/Ea-Nasir-Activity/)

**Cuneiform Capitalism** is an interactive trading game designed as a teaching tool to explore risk and reward tradeoffs, business ethics, and the economic impact of institutions. 

## About the Game
You are a copper merchant. Over 10 trading rounds, you will ship copper ingots to buyers and decide how carefully to inspect each shipment. Defective copper means refunds, reputation damage — and sometimes worse. 

Students and players are forced to answer a fundamental business question: *Will short-term corner-cutting actually pay off?*

### Historical Context: Who was Ea-Nasir?
This simulation is inspired after a real historical figure. **Ea-Nasir** was a copper merchant in ancient Mesopotamia (circa 1750 BC) who is infamous for receiving the [oldest known written customer complaint](https://en.wikipedia.org/wiki/Complaint_tablet_to_Ea-nasir). The complaint was preserved on a clay tablet by a deeply unsatisfied buyer named Nanni, who was furious over receiving sub-standard copper ingots and poor customer service. 

**Teaching Tip:** Sharing this historical anecdote (and the Wikipedia link) with students serves as a highly engaging icebreaker before they play. It demonstrates that the core business concepts of quality control, supply chain management, and reputational risk have existed for nearly 4,000 years.

## Game Features

### Choose Your Market
Players must navigate their business strategy within different institutional frameworks:
* 🏺 **Ancient Bazaar:** Weak institutions. Your reputation is your only contract — word of bad copper spreads fast.
* 🏛️ **Modern Corporate:** Strong institutions. Courts enforce contracts, but legal violations are very costly.

### Your Trading Philosophy (Optional)
Players can adopt a specific trading philosophy to test different business strategies:
* **Short-Term Maximizer:** Profit now, worry later
* **Reputation Builder:** Play the long game
* **Risk Minimizer:** Avoid catastrophic losses

## Educational Value
This activity is perfect for courses in finance, economics, risk management, and business ethics. It provides a hands-on way for students to experience:
* Quality control vs. cost savings
* The financial value of a good reputation
* How differing legal and institutional environments (weak vs. strong) alter risk calculations

## Educator Guide: Classroom Integration
This simulation is designed as a supplementary tool for teaching **Risk and Reward Tradeoffs**, **Business Ethics**, **Quality Control**, and **Institutional Economics**.

### The Simulation Mechanics
To help students understand the underlying concepts, the tool relies on the following game mechanics across 10 trading rounds:
* **Inspection Costs vs. Defect Risks:** Students must decide how carefully to inspect shipments. High inspection reduces profit margins but prevents defective copper from reaching the buyer. Skipping inspections saves money upfront but drastically increases the risk of defects.
* **The Cost of Failure:** Defective shipments trigger immediate financial losses (refunds) and intangible losses (reputation damage). 
* **Institutional Environments:** The game calculates risk differently based on the chosen market. The **Ancient Bazaar** models weak institutions where word-of-mouth and reputation are the only enforcement mechanisms. The **Modern Corporate** setting models strong institutions where courts enforce contracts, making legal violations financially devastating.

## Getting Started
Ready to test your skills in the copper trade? 

**[Begin Trading →](https://financeprofessormckee.github.io/Ea-Nasir-Activity/)**


### Model tests

Run `node tests/model-tests.cjs` from the repository root to check shipment
balances, reputation thresholds and strategy comparisons in both markets. It also
plays seasons through the page's own buttons to check the order and result screens,
the Final Ledger and saved games.

### Accessibility

This activity has been audited against WCAG 2.2 Level AA, and against WCAG 2.1 Level AA including 4.1.1 Parsing. It conforms to both. The full conformance report, with measured contrast ratios and the ADA Title II statement, is in [ACCESSIBILITY.md](ACCESSIBILITY.md).

### License and Citation

The source code for this web application is licensed under the [MIT License](LICENSE). You are free to use, modify, and distribute the software.

The pedagogical framing, narrative text, and specific simulation parameters (The "Cuneiform Capitalism" scenario) are the intellectual property of Eric McKee. If you use or adapt this simulation for your own courses, please cite this repository.

---
*Created by [Eric McKee](https://github.com/financeprofessormckee).*

