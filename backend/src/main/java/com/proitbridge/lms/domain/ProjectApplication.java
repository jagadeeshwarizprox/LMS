package com.proitbridge.lms.domain;

import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.CompoundIndex;
import org.springframework.data.mongodb.core.index.CompoundIndexes;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

/**
 * One learner and one announced project: a permission to apply, the application itself,
 * and a removal, all on the same record so there is only ever one per pair (the unique
 * index enforces it, including against a double click).
 *
 * Nothing is deleted. Every change is appended to events with who made it and why.
 */
@CompoundIndexes({
    @CompoundIndex(name = "offering_learner", def = "{'offeringId': 1, 'learnerId': 1}", unique = true),
    @CompoundIndex(name = "offering_status", def = "{'offeringId': 1, 'status': 1}"),
    @CompoundIndex(name = "learner", def = "{'learnerId': 1}")
})
@Document("project_applications")
public class ProjectApplication {
    @Id private String id;
    private String offeringId;
    private String learnerId;
    /** PERMITTED (may apply, has not) | JOINED | REMOVED | NONE (permission withdrawn before use) */
    private String status;
    /** Given permission to apply without every mandatory module completed. */
    private boolean permitted;
    private String permittedBy;
    private String permittedByName;
    private String permitReason;
    private Instant permittedAt;
    /** Removed, then let back in by a mentor or admin: may apply again. */
    private boolean rejoinAllowed;
    private String why;
    private String understanding;
    private String similarWork;
    /** Joined on permission rather than on completed modules. */
    private boolean joinedOnPermission;
    private Instant joinedAt;
    private Instant removedAt;
    private String removedBy;
    private String removedByName;
    private String removeReason;
    private List<Event> events = new ArrayList<>();

    /** One thing that happened, appended, never edited. */
    public static class Event {
        private String action;
        private String byId;
        private String byName;
        private String note;
        private Instant at = Instant.now();
        public Event() { }
        public Event(String action, String byId, String byName, String note) {
            this.action = action; this.byId = byId; this.byName = byName; this.note = note;
        }
        public String getAction() { return action; }
        public void setAction(String action) { this.action = action; }
        public String getById() { return byId; }
        public void setById(String byId) { this.byId = byId; }
        public String getByName() { return byName; }
        public void setByName(String byName) { this.byName = byName; }
        public String getNote() { return note; }
        public void setNote(String note) { this.note = note; }
        public Instant getAt() { return at; }
        public void setAt(Instant at) { this.at = at; }
    }

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }
    public String getOfferingId() { return offeringId; }
    public void setOfferingId(String offeringId) { this.offeringId = offeringId; }
    public String getLearnerId() { return learnerId; }
    public void setLearnerId(String learnerId) { this.learnerId = learnerId; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public boolean isPermitted() { return permitted; }
    public void setPermitted(boolean permitted) { this.permitted = permitted; }
    public String getPermittedBy() { return permittedBy; }
    public void setPermittedBy(String permittedBy) { this.permittedBy = permittedBy; }
    public String getPermittedByName() { return permittedByName; }
    public void setPermittedByName(String permittedByName) { this.permittedByName = permittedByName; }
    public String getPermitReason() { return permitReason; }
    public void setPermitReason(String permitReason) { this.permitReason = permitReason; }
    public Instant getPermittedAt() { return permittedAt; }
    public void setPermittedAt(Instant permittedAt) { this.permittedAt = permittedAt; }
    public boolean isRejoinAllowed() { return rejoinAllowed; }
    public void setRejoinAllowed(boolean rejoinAllowed) { this.rejoinAllowed = rejoinAllowed; }
    public String getWhy() { return why; }
    public void setWhy(String why) { this.why = why; }
    public String getUnderstanding() { return understanding; }
    public void setUnderstanding(String understanding) { this.understanding = understanding; }
    public String getSimilarWork() { return similarWork; }
    public void setSimilarWork(String similarWork) { this.similarWork = similarWork; }
    public boolean isJoinedOnPermission() { return joinedOnPermission; }
    public void setJoinedOnPermission(boolean joinedOnPermission) { this.joinedOnPermission = joinedOnPermission; }
    public Instant getJoinedAt() { return joinedAt; }
    public void setJoinedAt(Instant joinedAt) { this.joinedAt = joinedAt; }
    public Instant getRemovedAt() { return removedAt; }
    public void setRemovedAt(Instant removedAt) { this.removedAt = removedAt; }
    public String getRemovedBy() { return removedBy; }
    public void setRemovedBy(String removedBy) { this.removedBy = removedBy; }
    public String getRemovedByName() { return removedByName; }
    public void setRemovedByName(String removedByName) { this.removedByName = removedByName; }
    public String getRemoveReason() { return removeReason; }
    public void setRemoveReason(String removeReason) { this.removeReason = removeReason; }
    public List<Event> getEvents() { return events; }
    public void setEvents(List<Event> events) { this.events = events; }
}
