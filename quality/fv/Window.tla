----------------------------- MODULE Window ------------------------------
EXTENDS Naturals

\* Две последовательные ревизии. moves считает вызовы отправки до проверки stale.
VARIABLES stage, checked, picked, committed, moves
vars == <<stage, checked, picked, committed, moves>>
channels == {"drop", "exchange"}
Init == /\ stage = "target" /\ checked = 0
        /\ picked = "-" /\ committed = "-" /\ moves = 0

Inspect == /\ stage = "target" /\ checked' = 1 - checked
           /\ UNCHANGED <<stage, picked, committed, moves>>
Continue == /\ stage = "target" /\ stage' = "dest" /\ checked' = 0
            /\ moves' = moves + 1 /\ UNCHANGED <<picked, committed>>
Pick(c) == /\ picked # c /\ picked' = c
           /\ UNCHANGED <<stage, checked, committed, moves>>
PickDrop == stage = "dest" /\ Pick("drop")
PickExchange == stage = "dest" /\ Pick("exchange")
Cancel == stage = "dest" /\ Pick("-")
Confirm == /\ stage = "dest" /\ picked \in channels
           /\ stage' = "done" /\ committed' = picked /\ picked' = "-"
           /\ moves' = moves + 1 /\ UNCHANGED checked
RejectRepeat == stage = "done" /\ UNCHANGED vars

Next == Inspect \/ Continue \/ PickDrop \/ PickExchange \/ Cancel \/ Confirm \/ RejectRepeat
Spec == Init /\ [][Next]_vars

TypeOK == /\ stage \in {"target", "dest", "done"} /\ checked \in 0..1
          /\ picked \in channels \cup {"-"} /\ committed \in channels \cup {"-"}
          /\ (stage # "target" => checked = 0) /\ (stage # "dest" => picked = "-")
OneMovePerPhase == /\ moves = CASE stage = "target" -> 0 [] stage = "dest" -> 1 [] OTHER -> 2
                   /\ (committed \in channels <=> stage = "done")
OptionalInspection == stage = "target" => (ENABLED Inspect /\ ENABLED Continue)
Reversible == stage = "dest" => /\ (ENABLED Cancel <=> picked # "-")
                                /\ (ENABLED Confirm <=> picked # "-")
                                /\ (picked = "drop" \/ ENABLED PickDrop)
                                /\ (picked = "exchange" \/ ENABLED PickExchange)
\* Игрок может перечитывать записи. Из любого состояния есть путь к выходу.
Remaining == CASE stage = "target" -> 3 [] stage = "done" -> 0 [] picked = "-" -> 2 [] OTHER -> 1
ExitReachable == Remaining = 0 \/ ENABLED (Next /\ Remaining' < Remaining)
OnlyConfirmed == [][(committed' # committed) => (stage = "dest" /\ picked \in channels /\ committed' = picked)]_vars
NoRepeat == [][stage = "done" => UNCHANGED vars]_vars
==========================================================================
