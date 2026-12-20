----------------------------- MODULE Receipts -----------------------------
EXTENDS Naturals, FiniteSets

\* Первая доска. 1, 2 и 3 — повторившиеся платежи, 4 — другая покупка.
\* Числа обозначают роли в модели. В интерфейсе платёж может иметь иной номер.
VARIABLES a, b, c, kind
vars == <<a, b, c, kind>>
Orders == 1..3
Selected == {a, b, c} \ {0}

Place(x, y, z) == /\ a' = x /\ b' = y /\ c' = z
                  /\ kind' = IF x = 0 THEN "empty" ELSE IF y = 0 THEN "single"
                             ELSE IF 4 \in {x, y} THEN "mismatch" ELSE IF z = 0 THEN "pair"
                             ELSE IF z = 4 THEN "miss" ELSE "solved"
Init == /\ a = 0 /\ b = 0 /\ c = 0 /\ kind = "empty"

Pick(x) == IF x = a THEN Place(b, c, 0) ELSE IF x = b THEN Place(a, c, 0)
           ELSE IF x = c THEN Place(a, b, 0) ELSE IF a = 0 THEN Place(x, 0, 0)
           ELSE IF b = 0 THEN Place(a, x, 0) ELSE IF kind = "mismatch" THEN Place(b, x, 0)
           ELSE Place(a, b, x)
\* Конъюнкция сохраняет в DOT отдельные имена четырёх действий вместо общего Pick.
Pick1 == /\ TRUE /\ Pick(1)
Pick2 == /\ TRUE /\ Pick(2)
Pick3 == /\ TRUE /\ Pick(3)
Pick4 == /\ TRUE /\ Pick(4)
Reset == /\ TRUE /\ Place(0, 0, 0)
Select == Pick1 \/ Pick2 \/ Pick3 \/ Pick4
Next == Pick1 \/ Pick2 \/ Pick3 \/ Pick4 \/ Reset
Spec == Init /\ [][Next]_vars

TypeOK == /\ {a, b, c} \subseteq 0..4
          /\ kind \in {"empty", "single", "mismatch", "pair", "miss", "solved"}
Distinct == Cardinality(Selected) = (IF a = 0 THEN 0 ELSE IF b = 0 THEN 1 ELSE IF c = 0 THEN 2 ELSE 3)
ExactMatch == /\ (kind = "solved") <=> (Selected = Orders)
              /\ (kind = "miss") <=> (c = 4)
              /\ (kind = "pair") <=> (Cardinality(Selected) = 2 /\ Selected \subseteq Orders)
\* Достаточно снять лишнюю квитанцию и выбрать недостающие. Сброс не обязателен.
Distance == Cardinality(Orders \ Selected) + Cardinality(Selected \ Orders)
CanFinish == kind = "solved" \/ ENABLED (Select /\ Distance' < Distance)
CanClear == ENABLED (Reset /\ kind' = "empty" /\ Selected' = {})
KeepPair == [][(kind \in {"pair", "miss"} /\ kind' \in {"miss", "solved"})
                => UNCHANGED <<a, b>>]_vars
==========================================================================
