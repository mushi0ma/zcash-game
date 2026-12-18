------------------------------- MODULE Pact -------------------------------
EXTENDS Naturals

\* 1 и 2 — две охоты, 3 — до ответа о ключе, 4 — после него.
VARIABLES stage, delegated, promised, status, key
vars == <<stage, delegated, promised, status, key>>
Init == /\ stage = 1 /\ delegated = {} /\ promised = 0 /\ status = "none" /\ key = "-"

Hunt == /\ stage \in {1, 2} /\ stage' = stage + 1 /\ UNCHANGED key
Pattern == Hunt /\ UNCHANGED <<delegated, promised, status>>
Delegate == Hunt /\ delegated' = delegated \cup {stage} /\ UNCHANGED <<promised, status>>
Promise == /\ Hunt /\ promised = 0 /\ promised' = stage
           /\ delegated' = delegated \cup {stage} /\ status' = "pending"
RejectRepeat == /\ stage = 2 /\ promised = 1 /\ UNCHANGED vars

Answer(k) == /\ stage' = 4 /\ key' = k
             /\ UNCHANGED <<delegated, promised>>
             /\ status' = IF promised = 0 THEN "none" ELSE IF k = "refuse" THEN "broken" ELSE "kept"
Full == stage = 3 /\ Answer("full")
Incoming == stage = 3 /\ Answer("incoming")
Refuse == stage = 3 /\ Answer("refuse")
\* В этих профилях открытие адресов у Тимура и прочие решения не меняют договор.
Other == stage > 1 /\ UNCHANGED vars
Next == Pattern \/ Delegate \/ Promise \/ RejectRepeat \/ Full \/ Incoming \/ Refuse \/ Other
Spec == Init /\ [][Next]_vars

TypeOK == /\ stage \in 1..4 /\ delegated \subseteq {1, 2} /\ \A t \in delegated : t < stage
          /\ promised \in delegated \cup {0} /\ key \in {"-", "full", "incoming", "refuse"}
PromiseGate == ENABLED Promise <=> (stage \in {1, 2} /\ promised = 0)
FreeAnswer == stage = 3 => (ENABLED Full /\ ENABLED Incoming /\ ENABLED Refuse)
Resolution == /\ (stage < 4) = (key = "-")
              /\ (status = "none") = (promised = 0)
              /\ (status = "pending") = (promised # 0 /\ stage < 4)
              /\ (status = "kept") = (promised # 0 /\ key \in {"full", "incoming"})
              /\ (status = "broken") = (promised # 0 /\ key = "refuse")
NoRewrite == [][(promised # 0 => promised' = promised) /\ delegated \subseteq delegated'
                /\ (stage = 4 => UNCHANGED vars)]_vars
============================================================================
