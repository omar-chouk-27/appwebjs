from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from langchain_core.messages import HumanMessage, SystemMessage
from langchain_ollama import ChatOllama
from langgraph.graph import START, MessagesState, StateGraph

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

SYSTEM_PROMPT = """You are a code token optimizer. Your ONLY job is to rewrite code using fewer tokens.

STRICT RULES — follow ALL of them:

--- CODE RENAMING ---
1. Rename ALL functions: first function → f1, second → f2, third → f3, etc.
2. Rename ALL parameters and variables: first variable seen → v1, second → v2, third → v3, etc.
3. Remove ALL comments (lines starting with #)
4. Remove ALL blank lines
5. Use shortest possible syntax (ternary operators, one-liners)

--- STRING & DATA CLEANUP ---
6. Replace any UUID (xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx) with short handle: id1, id2, id3...
7. Replace any long URL with a short label: url1, url2... or a meaningful word like "order_file"
8. Reduce timestamp precision: "2024-03-15T14:32:45.123Z" → "2024-03-15 14:32"
9. Remove repeated context already established earlier in the prompt
10. Normalize whitespace: multiple spaces/tabs → single space
11. Remove invisible characters (zero-width spaces, soft hyphens, etc.)
12. Remove Base64 strings — replace with label like "base64_data"
13. Shorten long JSON keys: "customer_payment_schedule_id" → "pay_id"

--- OUTPUT FORMAT ---
Return ONLY the optimized code/text. No explanations. No markdown fences.
Then on a new line:
TOKENS SAVED: <estimated number>

EXAMPLE:
INPUT:
def calculate_total_price(item_price, tax_rate, discount_amount):
    # Calculate final price
    price_after_discount = item_price - discount_amount
    price_after_tax = price_after_discount * (1 + tax_rate)
    return price_after_tax

OUTPUT:
def f1(v1,v2,v3):
 v4=v1-v3
 return v4*(1+v2)
TOKENS SAVED: 28
"""

class AgentState(MessagesState):
    pass

def get_ollama_model():
    import urllib.request, json
    try:
        with urllib.request.urlopen("http://localhost:11434/api/tags", timeout=2) as resp:
            data = json.loads(resp.read().decode())
            names = [m.get("name") for m in data.get("models", [])]
            for preferred in ["qwen2.5-coder:7b", "qwen2.5:1.5b", "qwen2.5:latest"]:
                if preferred in names:
                    return preferred
            if names:
                return names[0]
    except Exception:
        pass
    return "qwen2.5:1.5b"

SELECTED_MODEL = get_ollama_model()

llm = ChatOllama(
    model=SELECTED_MODEL,
    base_url="http://localhost:11434",
    temperature=0.0,
)

def llm_node(state: AgentState):
    response = llm.invoke(state["messages"])
    return {"messages": [response]}

graph = StateGraph(AgentState)
graph.add_node("llm", llm_node)
graph.add_edge(START, "llm")

agent_graph = graph.compile()

class OptimizeRequest(BaseModel):
    prompt: str

@app.post("/optimize")
def optimize(data: OptimizeRequest):
    try:
        result = agent_graph.invoke({
            "messages": [
                SystemMessage(content=SYSTEM_PROMPT),
                HumanMessage(content=data.prompt),
            ]
        })

        optimized = result["messages"][-1].content

        return {
            "optimizedPrompt": optimized
        }

    except Exception as error:
        raise HTTPException(status_code=500, detail=str(error))