---------------------------- MODULE Session ----------------------------
EXTENDS Naturals

CONSTANT RevisionLimit
VARIABLES revision, history
vars == <<revision, history>>

\* 0: пролог, 1: начало охоты, 2: на охоте открыт один адрес.
Histories == 0..2
CanPublish == revision < RevisionLimit
Init == /\ revision = 0 /\ history = 0

Play ==
    /\ CanPublish /\ history < 2
    /\ revision' = revision + 1 /\ history' = history + 1
NoChange ==
    /\ CanPublish /\ history > 0
    /\ revision' = revision + 1 /\ UNCHANGED history
ResetSession ==
    /\ CanPublish /\ revision' = revision + 1 /\ history' = 0
ImportHistory ==
    /\ CanPublish /\ revision' = revision + 1 /\ history' \in Histories
StaleTurn ==
    /\ \E requested \in 0..RevisionLimit : requested # revision
    /\ UNCHANGED vars
InvalidTurn == UNCHANGED vars
InvalidSave == UNCHANGED vars

Next == Play \/ NoChange \/ ResetSession \/ ImportHistory \/ StaleTurn \/ InvalidTurn \/ InvalidSave
Spec == Init /\ [][Next]_vars

TypeOK == /\ revision \in 0..RevisionLimit
          /\ history \in Histories
          /\ revision = 0 => history = 0
\* Чистое ожидание допускается [Next]_vars. У ответа без записи должен быть отдельный переход.
NoChangeReady == (CanPublish /\ history > 0) =>
    ENABLED (NoChange /\ revision' = revision + 1 /\ UNCHANGED history)
AcceptedAdvancesRevision ==
    [][(Play \/ NoChange \/ ResetSession \/ ImportHistory) => revision' = revision + 1]_vars
RejectedKeepsSnapshot ==
    [][(StaleTurn \/ InvalidTurn \/ InvalidSave) => UNCHANGED vars]_vars
=========================================================================
