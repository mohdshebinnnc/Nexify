# Nexify - AI Coding Tutor

An AI-powered coding tutor that helps developers and students understand, debug, and improve their code using intelligent explanations and analysis.

This platform allows users to write or paste code and receive:

- Step-by-step explanations
- Bug detection
- Code optimization suggestions
- Time and space complexity analysis
- Interview-style coding questions

The project integrates modern web technologies with artificial intelligence to create an interactive learning environment.

---

# ✨ Features

## 1️⃣ Code Explanation

Paste code and receive a detailed explanation.

**Example:**

**Input:**

```javascript
for (let i = 0; i < 5; i++) {
  console.log(i);
}
```

**Output:**

The loop runs 5 times.

- i = 0 → prints 0
- i = 1 → prints 1
- i = 2 → prints 2
- i = 3 → prints 3
- i = 4 → prints 4

## 2️⃣ Bug Detection

The AI detects errors and suggests fixes.

**Example:**

```javascript
let x = 10
console.log(X)
```

**Response:**

Error: JavaScript is case-sensitive.  
X is different from x.

**Correct code:**

```javascript
console.log(x)
```

## 3️⃣ Code Improvement Suggestions

The AI suggests:

- Better coding practices
- Performance improvements
- Cleaner logic

## 4️⃣ Time and Space Complexity Analysis

The AI analyzes algorithms and returns complexity.

**Example:**

- Time Complexity: O(n)
- Space Complexity: O(1)

## 5️⃣ AI Interview Mode

The AI asks interview-style questions based on the submitted code.

**Example:**

- Why did you use this approach?
- Can this algorithm be optimized?
- What is the time complexity?

## 6️⃣ Code Playground

Users can write and edit code directly in the browser using a powerful code editor similar to VS Code.

---

# 🛠 Tech Stack

## Frontend
- **Next.js** – React framework for building full-stack applications
- **React** – UI library
- **Tailwind CSS** – Utility-first styling framework
- **Monaco Editor** – Code editor component

## Backend
- **Next.js API Routes** – Server-side logic

## Artificial Intelligence
- **Google Gemini API** – AI-powered code analysis

## Database
- **PostgreSQL** – Relational database
- **Neon Serverless Database** – Cloud-hosted PostgreSQL

---

# 🏗 System Architecture

```
User
  |
  v
Frontend (Next.js)
  |
  v
API Routes
  |
  v
Gemini AI API
  |
  v
PostgreSQL Database (Neon)
```

**Flow:**

1. User submits code
2. Frontend sends request to API
3. API sends prompt to Gemini AI
4. Gemini generates explanation
5. Data is optionally stored in PostgreSQL
6. Response is returned to the user

---

# 📁 Project Structure

```
ai-coding-tutor
│
├── app
│   ├── page.tsx
│   ├── api
│   │   ├── explain
│   │   │   └── route.ts
│   │   ├── debug
│   │   │   └── route.ts
│   │   └── complexity
│   │       └── route.ts
│
├── components
│   ├── CodeEditor.tsx
│   ├── AIResponse.tsx
│   └── Navbar.tsx
│
├── lib
│   ├── gemini.ts
│   └── db.ts
│
├── styles
│
└── README.md
```

---

# ⚙️ Installation

### 1. Clone the repository

```bash
git clone https://github.com/yourusername/ai-coding-tutor.git
cd ai-coding-tutor
```

### 2. Install dependencies

```bash
npm install
```

### 3. Setup environment variables

Create a `.env.local` file.

```
GEMINI_API_KEY=your_gemini_api_key
DATABASE_URL=your_neon_postgresql_url
```

### 4. Run the project

```bash
npm run dev
```

Application runs on:

http://localhost:3000

---

# 📡 API Example

**Endpoint:**  
POST `/api/explain`

**Request:**

```json
{
  "code": "for (let i = 0; i < 5; i++) console.log(i)"
}
```

**Response:**

```json
{
  "explanation": "This loop runs 5 times and prints numbers from 0 to 4."
}
```

---

# 🚀 Future Improvements

- VS Code extension integration
- Multi-language code support
- Code execution sandbox
- Authentication system
- Save history of analyzed code
- AI pair programming mode
- Learning analytics dashboard

---

# 🎯 Use Cases

This platform helps:

- Students learning programming
- Developers debugging code
- Interview preparation
- Understanding algorithms
- Practicing coding problems

---

# 🤝 Contributing

Contributions are welcome.

**Steps:**

1. Fork the repository
2. Create a feature branch
3. Commit changes
4. Submit a pull request

---

# 📄 License

This project is licensed under the MIT License.