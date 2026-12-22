package com.proitbridge.lms.domain;

import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

/**
 * A project announced to learners: what it is, when it runs, who mentors it and which
 * modules a learner must have completed to apply.
 *
 * Every published one is shown to every learner. Whether a learner may apply is worked
 * out from their own progress (each mandatory module completed with Mark as completed),
 * or from a permission an admin or one of the project's mentors gave them. There is no
 * selection step: an eligible learner who applies has joined.
 *
 * The calendar is fixed: five project weeks from the start date, then two weeks in which
 * only task submissions and reviews happen, then closed. Dates are IST calendar days
 * written yyyy-MM-dd.
 *
 * Separate from the catalogue {@link Project} and its runs, which an admin still enrols
 * learners onto directly.
 */
@Document("project_offerings")
public class ProjectOffering {
    public static final int PROJECT_WEEKS = 5;
    public static final int SUBMISSION_WEEKS = 2;

    @Id private String id;
    private String title;
    /** One of the categories the admin keeps (settings key projects.categories); the product keeps no list of its own. */
    private String category;
    /** The only description: a few lines, shown in the list and on the project page. */
    private String summary;
    /** yyyy-MM-dd, the first day of week one */
    private String startDate;
    /** yyyy-MM-dd, the last day a learner can apply */
    private String applyBy;
    @Indexed private List<String> mentorIds = new ArrayList<>();
    private List<Prerequisite> prerequisites = new ArrayList<>();
    /**
     * On (the default): a learner must complete every mandatory module to apply. Off:
     * anyone may apply, and the modules are shown as recommended only. Projects saved
     * before this switch existed read as on.
     */
    private boolean modulesRequired = true;
    private List<Week> weeks = new ArrayList<>();
    /** A learner a mentor removed may apply again by themselves. Off: only with a new permission. */
    private boolean allowRejoin;
    /** DRAFT | PUBLISHED | CANCELLED | COMPLETED */
    @Indexed private String status = "DRAFT";
    private String cancelReason;
    private String createdBy;
    private Instant createdAt = Instant.now();
    private Instant updatedAt;
    private Instant publishedAt;

    /** A module the learner should have completed. Mandatory ones decide eligibility. */
    public static class Prerequisite {
        private String moduleId;
        private boolean mandatory = true;
        public Prerequisite() { }
        public String getModuleId() { return moduleId; }
        public void setModuleId(String moduleId) { this.moduleId = moduleId; }
        public boolean isMandatory() { return mandatory; }
        public void setMandatory(boolean mandatory) { this.mandatory = mandatory; }
    }

    /** One project week: what it is about. Sessions and tasks hang off the number. */
    public static class Week {
        private int number;
        private String title;
        private String agenda;
        public Week() { }
        public Week(int number) { this.number = number; }
        public int getNumber() { return number; }
        public void setNumber(int number) { this.number = number; }
        public String getTitle() { return title; }
        public void setTitle(String title) { this.title = title; }
        public String getAgenda() { return agenda; }
        public void setAgenda(String agenda) { this.agenda = agenda; }
    }

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }
    public String getTitle() { return title; }
    public void setTitle(String title) { this.title = title; }
    public String getCategory() { return category; }
    public void setCategory(String category) { this.category = category; }
    public String getSummary() { return summary; }
    public void setSummary(String summary) { this.summary = summary; }
    public String getStartDate() { return startDate; }
    public void setStartDate(String startDate) { this.startDate = startDate; }
    public String getApplyBy() { return applyBy; }
    public void setApplyBy(String applyBy) { this.applyBy = applyBy; }
    public List<String> getMentorIds() { return mentorIds; }
    public void setMentorIds(List<String> mentorIds) { this.mentorIds = mentorIds; }
    public List<Prerequisite> getPrerequisites() { return prerequisites; }
    public void setPrerequisites(List<Prerequisite> prerequisites) { this.prerequisites = prerequisites; }
    public List<Week> getWeeks() { return weeks; }
    public void setWeeks(List<Week> weeks) { this.weeks = weeks; }
    public boolean isModulesRequired() { return modulesRequired; }
    public void setModulesRequired(boolean modulesRequired) { this.modulesRequired = modulesRequired; }
    public boolean isAllowRejoin() { return allowRejoin; }
    public void setAllowRejoin(boolean allowRejoin) { this.allowRejoin = allowRejoin; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public String getCancelReason() { return cancelReason; }
    public void setCancelReason(String cancelReason) { this.cancelReason = cancelReason; }
    public String getCreatedBy() { return createdBy; }
    public void setCreatedBy(String createdBy) { this.createdBy = createdBy; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
    public Instant getPublishedAt() { return publishedAt; }
    public void setPublishedAt(Instant publishedAt) { this.publishedAt = publishedAt; }
}
