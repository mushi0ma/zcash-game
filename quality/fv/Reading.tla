----------------------------- MODULE Reading -----------------------------
EXTENDS Naturals

\* Две независимые позиции. Один граф не содержит смены игровой фазы.
VARIABLES ended, page
vars == <<ended, page>>
Init == /\ ended \in 0..1
        /\ page = "closed"

\* Недоступное действие оставляет страницу на месте. Метка остаётся в графе.
Notes == /\ page' = IF page = "closed" THEN "notes" ELSE page
         /\ UNCHANGED ended
Epilogue == /\ page' = IF page = "closed" /\ ended = 1 THEN "first" ELSE page
            /\ UNCHANGED ended
NextPage == /\ page' = CASE page = "first"  -> "second"
                        [] page = "second" -> "closed"
                        [] OTHER           -> page
            /\ UNCHANGED ended
Back == /\ page' = IF page = "second" THEN "first" ELSE page
        /\ UNCHANGED ended
Close == /\ page' = "closed"
         /\ UNCHANGED ended
Redraw == /\ page' = "closed"
          /\ UNCHANGED ended

Next == Notes \/ Epilogue \/ NextPage \/ Back \/ Close \/ Redraw
Spec == Init /\ [][Next]_vars

TypeOK == ended \in 0..1 /\ page \in {"closed", "notes", "first", "second"}
EndingGate == page \in {"first", "second"} => ended = 1
Available == page = "closed" =>
               /\ ENABLED (Notes /\ page' = "notes")
               /\ (ended = 1 <=> ENABLED (Epilogue /\ page' = "first"))
OneStepExit == /\ ENABLED (Close /\ page' = "closed")
               /\ ENABLED (Redraw /\ page' = "closed")
TurnBothWays == /\ (page = "first" => ENABLED (NextPage /\ page' = "second"))
                /\ (page = "second" => ENABLED (Back /\ page' = "first"))
Finish == page = "second" => ENABLED (NextPage /\ page' = "closed")
SameCase == [][UNCHANGED ended]_vars
============================================================================
