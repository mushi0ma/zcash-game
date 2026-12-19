--------------------------- MODULE ReplayCase ----------------------------
EXTENDS Naturals

\* Два исходных дела с входящим ключом и молчанием. При открытом пути
\* после ответа о ключе сразу начинается защита. В другом деле возможен счёт.
VARIABLES route, origin, stage, key, reply, compared, writes
vars == <<route, origin, stage, key, reply, compared, writes>>
Keys == {"full", "incoming", "refuse"}
Copy == origin # "main"
Original == /\ origin = "main" /\ stage = "end" /\ key = "incoming"
            /\ reply = "silence" /\ compared = 0
Init == /\ route \in {"public", "together"} /\ Original /\ writes = 0

Start(at, previous) ==
    /\ origin' = at /\ stage' = at /\ key' = previous /\ reply' = "-"
    /\ UNCHANGED <<route, compared, writes>>
ReplayKey == ~Copy /\ stage = "end" /\ Start("key", "-")
ReplayDefense == ~Copy /\ stage = "end" /\ Start("defense", "incoming")
Leave == /\ origin' = "main" /\ stage' = "end" /\ key' = "incoming"
         /\ reply' = "silence" /\ compared' = 0 /\ UNCHANGED <<route, writes>>
ReturnToEnding == Copy /\ Leave
Reload == Copy /\ Leave
ResetCopy == Copy /\ Leave

Choose(k) ==
    /\ key' = k
    /\ stage' = IF route = "public" THEN "defense"
                ELSE IF k = "full" THEN "account" ELSE "cash"
    /\ UNCHANGED <<route, origin, reply, compared, writes>>
Full == stage = "key" /\ Choose("full")
Incoming == stage = "key" /\ Choose("incoming")
Refuse == stage = "key" /\ Choose("refuse")
Advance(q) == /\ stage' = q
              /\ UNCHANGED <<route, origin, key, reply, compared, writes>>
Stay == stage = "account" /\ Advance("cash")
Move == stage = "account" /\ Advance("cash")
Now == stage = "cash" /\ Advance("defense")
Later == stage = "cash" /\ Advance("defense")
Answer(r) == /\ stage' = "court" /\ reply' = r
             /\ UNCHANGED <<route, origin, key, compared, writes>>
Silence == stage = "defense" /\ Answer("silence")
Dispute == stage = "defense" /\ Answer("dispute")
Finish == /\ stage = "court" /\ stage' = "end" /\ compared' = 1
          /\ UNCHANGED <<route, origin, key, reply, writes>>

\* Абсолютный номер ревизии не входит в конечный граф. Адаптер проверяет
\* старый номер и рост на единицу при каждом принятом действии.
StaleTurn == UNCHANGED vars
StaleStart == ~Copy /\ UNCHANGED vars
StaleReturn == Copy /\ UNCHANGED vars
RejectNested == Copy /\ UNCHANGED vars
RejectReturn == ~Copy /\ UNCHANGED vars
RejectReply == stage \in {"court", "end"} /\ UNCHANGED vars
Refusal == StaleTurn \/ StaleStart \/ StaleReturn \/ RejectNested \/ RejectReturn \/ RejectReply
Play == Full \/ Incoming \/ Refuse \/ Stay \/ Move \/ Now \/ Later \/ Silence \/ Dispute \/ Finish
Next == ReplayKey \/ ReplayDefense \/ ReturnToEnding \/ Reload \/ ResetCopy
        \/ Full \/ Incoming \/ Refuse \/ Stay \/ Move \/ Now \/ Later \/ Silence \/ Dispute \/ Finish
        \/ StaleTurn \/ StaleStart \/ StaleReturn \/ RejectNested \/ RejectReturn \/ RejectReply
Spec == Init /\ [][Next]_vars

TypeOK == /\ route \in {"public", "together"} /\ origin \in {"main", "key", "defense"}
          /\ stage \in {"key", "account", "cash", "defense", "court", "end"}
          /\ key \in Keys \cup {"-"} /\ reply \in {"-", "silence", "dispute"}
          /\ compared \in 0..1 /\ (~Copy => Original)
ReadOnly == writes = 0
StartGate == /\ (ENABLED ReplayKey <=> ~Copy) /\ (ENABLED ReplayDefense <=> ~Copy)
             /\ (ENABLED ReturnToEnding <=> Copy)
ExitReachable == Copy => (ENABLED ReturnToEnding /\ ENABLED Reload /\ ENABLED ResetCopy)
PlayReady == ENABLED Play <=> stage # "end"
RouteGate == /\ (stage = "key" <=> key = "-")
             /\ (stage \in {"key", "account", "cash"} => origin = "key")
             /\ (stage \in {"account", "cash"} => route = "together")
             /\ (stage = "account" => key = "full")
             /\ (origin = "defense" => key = "incoming")
OneAnswer == /\ (reply # "-" <=> stage \in {"court", "end"})
             /\ (stage = "defense" => (ENABLED Silence /\ ENABLED Dispute))
CompareAtEnd == compared = IF Copy /\ stage = "end" THEN 1 ELSE 0
PreserveCase == [][UNCHANGED route /\ (Copy /\ Copy' => origin' = origin)]_vars
RejectUnchanged == [][Refusal => UNCHANGED vars]_vars
==========================================================================
