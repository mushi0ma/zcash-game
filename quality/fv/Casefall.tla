---------------------------- MODULE Casefall ----------------------------
EXTENDS Naturals

\* Один показ. 0..10 — фактический срок, 11..13 — чеки, записка, окно.
\* Фазы обозначают границы времени. Браузер может пропустить кадр между ними.
VARIABLES shot, stage, term, starts, closes, writes
vars == <<shot, stage, term, starts, closes, writes>>
Hidden == 11
Active == {"mini", "sheets", "printed", "seal"}
Pending == Active \cup {"loading"}
Init == /\ shot \in 0..13 /\ stage = "idle" /\ term = Hidden
        /\ starts = 0 /\ closes = 0 /\ writes = 0

Go(s) == /\ stage' = s /\ UNCHANGED <<shot, term, starts, closes, writes>>
Action == stage = "idle" /\ Go("loading")
Restore == stage = "idle" /\ Go("done")
Reduced == stage = "idle" /\ Go("done")
Ready == /\ stage = "loading"
         /\ stage' = IF shot <= 10 THEN "sheets" ELSE "mini"
         /\ starts' = starts + 1 /\ UNCHANGED <<shot, term, closes, writes>>
PrintTerm == /\ stage = "sheets" /\ stage' = "printed" /\ term' = shot
             /\ UNCHANGED <<shot, starts, closes, writes>>
Stamp == stage = "printed" /\ shot > 0 /\ Go("seal")
Close == /\ stage' = "done" /\ term' = Hidden /\ closes' = closes + 1
         /\ UNCHANGED <<shot, starts, writes>>
Finish == (stage \in {"seal","mini"} \/ (stage = "printed" /\ shot = 0)) /\ Close
Skip == stage \in Pending /\ Close
Failure == stage \in Pending /\ Close
LateReady == stage \in Active \cup {"done"} /\ UNCHANGED vars
LateClose == stage = "done" /\ UNCHANGED vars
Next == Action \/ Restore \/ Reduced \/ Ready \/ PrintTerm \/ Stamp \/ Finish
        \/ Skip \/ Failure \/ LateReady \/ LateClose

\* Тайм-аут загрузки или продвижение времени в активной вкладке.
Progress == Ready \/ PrintTerm \/ Stamp \/ Finish \/ Failure
Spec == Init /\ [][Next]_vars /\ WF_vars(Progress)
TypeOK == /\ shot \in 0..13 /\ stage \in Pending \cup {"idle","done"}
          /\ starts \in 0..1 /\ closes \in 0..1
          /\ (stage \in Active => starts = 1 /\ (stage = "mini" <=> shot > 10))
          /\ (stage # "done" => closes = 0)
NoWrites == writes = 0
CanExit == stage \in Pending => ENABLED Skip /\ ENABLED Failure
HasNext == stage \in Pending => ENABLED (Ready \/ PrintTerm \/ Stamp \/ Finish)
CorrectTerm == term = IF stage \in {"printed", "seal"} THEN shot ELSE Hidden
NoZeroStamp == stage = "seal" => shot \in 1..10
FromAction == [][(starts' > starts => stage = "loading") /\ UNCHANGED shot]_vars
InOrder == [][(stage' = "printed" => stage \in {"sheets", "printed"})
              /\ (stage' = "seal" => stage \in {"printed", "seal"})]_vars
NeverRestart == [][stage = "done" => UNCHANGED vars]_vars
Terminates == (stage \in Pending) ~> (stage = "done")
=========================================================================
