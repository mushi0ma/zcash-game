------------------------------- MODULE Board -------------------------------
EXTENDS Naturals, FiniteSets

VARIABLES target, opened, linked
vars == <<target, opened, linked>>
Init == /\ target \in {1, 2}
        /\ opened = {1}
        /\ linked = {}

\* У Тимура общий расход A2 и A4 виден из истории любого из этих адресов.
Second == target = 2 /\ opened \cap {2, 4} # {}
Visible == IF target = 1 THEN 1..3 ELSE IF Second THEN 1..5 ELSE 1..4
Inputs == IF target = 1 THEN {} ELSE IF Second THEN {14, 24} ELSE {14}

Open == /\ \E a \in Visible \ opened : opened' = opened \cup {a}
        /\ UNCHANGED <<target, linked>>
Link == /\ \E pair \in Inputs \ linked : linked' = linked \cup {pair}
        /\ UNCHANGED <<target, opened>>
\* Например, у A1 и A3 нет общих входов на обеих досках.
Unproven == UNCHANGED vars
Next == Open \/ Link \/ Unproven
Spec == Init /\ [][Next]_vars

TypeOK == /\ target \in {1, 2} /\ 1 \in opened /\ opened \subseteq 1..5
          /\ linked \subseteq {14, 24}
VisibleOnly == /\ target = 1 => opened \subseteq 1..3
               /\ 5 \in opened => (2 \in opened \/ 4 \in opened)
ProvenOnly == /\ target = 1 => linked = {}
              /\ 24 \in linked => (2 \in opened \/ 4 \in opened)
\* Каждый недостающий факт можно получить без письма. Unproven расстояние не уменьшает.
\* A2 открывает вторую пару. Чтобы увидеть третий повтор, нужен A3 или A4.
Enough == Second /\ opened \cap {3, 4} # {}
Remaining == IF target = 1 THEN 0 ELSE 2 - Cardinality(linked) + (IF Enough THEN 0 ELSE 1)
PatternReachable == Remaining = 0 \/ ENABLED ((Open \/ Link) /\ Remaining' < Remaining)
Monotone == [][target' = target /\ opened \subseteq opened' /\ linked \subseteq linked']_vars
OneFact == [][Cardinality(opened' \ opened) + Cardinality(linked' \ linked) = 1]_vars
=============================================================================
