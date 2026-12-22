package com.proitbridge.lms.service;

import com.proitbridge.lms.domain.*;
import com.proitbridge.lms.repo.*;
import com.proitbridge.lms.security.AuthUser;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;
import java.util.*;

/**
 * Announced projects: an admin creates and publishes one, every learner sees it, and a
 * learner who has completed its mandatory modules (or was given permission) applies and
 * is in. The project's mentors, and admins, see who joined, give permission to apply and
 * remove learners.
 *
 * Who may act is decided here as well as by URL: a mentor only ever reaches the projects
 * they are assigned to.
 */
@Service
public class ProjectOfferingService {

    private static final ZoneId IST = ZoneId.of("Asia/Kolkata");
    private static final Set<String> LEARNER_VISIBLE = Set.of("PUBLISHED", "CANCELLED", "COMPLETED");

    private final ProjectOfferingRepository offerings;
    private final ProjectApplicationRepository applications;
    private final LearnerRepository learners;
    private final UserRepository users;
    private final BatchRepository batches;
    private final ModuleRepository modules;
    private final AppSettingRepository settings;
    private final LearnerService learnerService;
    private final ActivityService activity;
    private final MongoTemplate mongo;

    public ProjectOfferingService(ProjectOfferingRepository offerings, ProjectApplicationRepository applications,
                                  LearnerRepository learners, UserRepository users, BatchRepository batches,
                                  ModuleRepository modules, AppSettingRepository settings,
                                  LearnerService learnerService, ActivityService activity, MongoTemplate mongo) {
        this.offerings = offerings; this.applications = applications; this.learners = learners;
        this.users = users; this.batches = batches; this.modules = modules; this.settings = settings;
        this.learnerService = learnerService; this.activity = activity; this.mongo = mongo;
    }

    /* ================================================================ authoring */

    /** What the form picks from: modules for prerequisites, mentors to assign. */
    public Map<String, Object> options() {
        List<Map<String, Object>> mods = new ArrayList<>();
        for (CourseModule m : modules.findAllByOrderByPositionAsc()) {
            Map<String, Object> r = new LinkedHashMap<>();
            r.put("id", m.getId());
            r.put("name", m.getName());
            r.put("published", m.isPublished());
            mods.add(r);
        }
        List<Map<String, Object>> mentors = new ArrayList<>();
        for (User u : users.findByRoleAndActiveTrue(User.Role.MENTOR)) {
            mentors.add(Map.of("id", u.getId(), "name", nameOf(u)));
        }
        mentors.sort(Comparator.comparing(m -> String.valueOf(m.get("name")).toLowerCase()));
        return Map.of("modules", mods, "mentors", mentors, "categories", categories());
    }

    /* ------------------------------------------------------------ categories */

    private static final String CATEGORIES_KEY = "projects.categories";

    /**
     * The categories a project can be filed under. Typed in by an admin and kept as data,
     * because the product itself names no subject, tool or language.
     */
    public List<String> categories() {
        return settings.findByKey(CATEGORIES_KEY)
                .map(s -> s.getValue() instanceof List<?> l ? l.stream().map(String::valueOf).toList() : List.<String>of())
                .orElse(List.of());
    }

    public List<String> addCategory(AuthUser me, String name) {
        String n = trim(name);
        if (n == null) throw bad("Type the category name.");
        if (n.length() > 60) throw bad("Keep the category name under 60 characters.");
        List<String> list = new ArrayList<>(categories());
        if (list.stream().anyMatch(c -> c.equalsIgnoreCase(n))) throw conflict("That category is already on the list.");
        list.add(n);
        saveCategories(list);
        activity.log(me.id(), me.email(), "PROJECT_CATEGORY_ADDED", "settings:" + CATEGORIES_KEY, n);
        return list;
    }

    /** Off the list for new projects; projects already filed under it keep it. */
    public List<String> removeCategory(AuthUser me, String name) {
        List<String> list = new ArrayList<>(categories());
        if (!list.removeIf(c -> c.equalsIgnoreCase(String.valueOf(name)))) throw notFoundCategory();
        saveCategories(list);
        activity.log(me.id(), me.email(), "PROJECT_CATEGORY_REMOVED", "settings:" + CATEGORIES_KEY, String.valueOf(name));
        return list;
    }

    private void saveCategories(List<String> list) {
        AppSetting s = settings.findByKey(CATEGORIES_KEY).orElseGet(() -> {
            AppSetting n = new AppSetting();
            n.setKey(CATEGORIES_KEY);
            return n;
        });
        s.setValue(list);
        settings.save(s);
    }

    private static ResponseStatusException notFoundCategory() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "That category is not on the list.");
    }

    /** Every announced project, newest first, with how many have joined. */
    public List<Map<String, Object>> listForStaff(AuthUser me) {
        List<ProjectOffering> list = isStaffAdmin(me)
                ? offerings.findByStatusInOrderByCreatedAtDesc(List.of("DRAFT", "PUBLISHED", "CANCELLED", "COMPLETED"))
                : offerings.findByMentorIdsOrderByCreatedAtDesc(me.id());
        List<Map<String, Object>> out = new ArrayList<>();
        for (ProjectOffering o : list) {
            Map<String, Object> v = summary(o);
            v.put("joined", applications.countByOfferingIdAndStatus(o.getId(), "JOINED"));
            v.put("permitted", applications.countByOfferingIdAndStatus(o.getId(), "PERMITTED"));
            v.put("removed", applications.countByOfferingIdAndStatus(o.getId(), "REMOVED"));
            /* joined in the last seven days: what the mentor desk calls out as new */
            v.put("joinedThisWeek", mongo.count(new Query(Criteria.where("offeringId").is(o.getId())
                    .and("status").is("JOINED")
                    .and("joinedAt").gte(Instant.now().minus(7, ChronoUnit.DAYS))), ProjectApplication.class));
            out.add(v);
        }
        return out;
    }

    public Map<String, Object> oneForStaff(AuthUser me, String id) {
        ProjectOffering o = staffOffering(me, id);
        Map<String, Object> v = full(o);
        v.put("prerequisiteModules", prerequisiteRows(o, null));
        v.put("mentors", mentorRows(o));
        return v;
    }

    /** Create (no id) or edit. Saved as it stands; publishing is where it must be complete. */
    public ProjectOffering save(AuthUser me, ProjectOffering body) {
        if (body.getTitle() == null || body.getTitle().isBlank()) {
            throw bad("Give the project a name.");
        }
        ProjectOffering o;
        if (body.getId() != null && !body.getId().isBlank()) {
            o = offerings.findById(body.getId()).orElseThrow(() -> notFound());
            if ("CANCELLED".equals(o.getStatus()) || "COMPLETED".equals(o.getStatus())) {
                throw conflict("This project is " + o.getStatus().toLowerCase() + " and can no longer be edited.");
            }
        } else {
            o = new ProjectOffering();
            o.setCreatedBy(me.id());
        }
        o.setTitle(body.getTitle().trim());
        String category = trim(body.getCategory());
        /* from the list, so projects stay grouped; one already saved keeps its category */
        if (category != null && !category.equals(o.getCategory())
                && categories().stream().noneMatch(category::equals)) {
            throw bad("Choose a category from the list, or add it to the list first.");
        }
        o.setCategory(category);
        o.setSummary(trim(body.getSummary()));
        o.setStartDate(dateOrNull(body.getStartDate(), "start date"));
        o.setApplyBy(dateOrNull(body.getApplyBy(), "application closing date"));
        o.setAllowRejoin(body.isAllowRejoin());
        o.setModulesRequired(body.isModulesRequired());

        /* mentors: active mentor accounts only, each once */
        Set<String> mentorIds = new LinkedHashSet<>();
        if (body.getMentorIds() != null) {
            for (String mid : body.getMentorIds()) {
                if (mid == null || mid.isBlank()) continue;
                User u = users.findById(mid).orElse(null);
                if (u == null || u.getRole() != User.Role.MENTOR) throw bad("One of the chosen mentors is not a mentor account.");
                mentorIds.add(mid);
            }
        }
        o.setMentorIds(new ArrayList<>(mentorIds));

        /* prerequisites: real modules, each once */
        List<ProjectOffering.Prerequisite> prereqs = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        if (body.getPrerequisites() != null) {
            for (ProjectOffering.Prerequisite p : body.getPrerequisites()) {
                if (p == null || p.getModuleId() == null || !seen.add(p.getModuleId())) continue;
                if (!modules.existsById(p.getModuleId())) throw bad("One of the chosen modules no longer exists.");
                prereqs.add(p);
            }
        }
        o.setPrerequisites(prereqs);

        /* always five weeks, numbered 1 to 5, titles and agendas as typed */
        List<ProjectOffering.Week> weeks = new ArrayList<>();
        for (int n = 1; n <= ProjectOffering.PROJECT_WEEKS; n++) {
            ProjectOffering.Week w = new ProjectOffering.Week(n);
            if (body.getWeeks() != null) {
                for (ProjectOffering.Week in : body.getWeeks()) {
                    if (in != null && in.getNumber() == n) {
                        w.setTitle(trim(in.getTitle()));
                        w.setAgenda(trim(in.getAgenda()));
                    }
                }
            }
            weeks.add(w);
        }
        o.setWeeks(weeks);

        if ("PUBLISHED".equals(o.getStatus())) checkPublishable(o, false);
        o.setUpdatedAt(Instant.now());
        boolean created = o.getId() == null;
        o = offerings.save(o);
        activity.log(me.id(), me.email(), created ? "PROJECT_ANNOUNCEMENT_CREATED" : "PROJECT_ANNOUNCEMENT_EDITED",
                "project_offering:" + o.getId(), o.getTitle());
        return o;
    }

    public ProjectOffering publish(AuthUser me, String id) {
        ProjectOffering o = offerings.findById(id).orElseThrow(this::notFound);
        if (!"DRAFT".equals(o.getStatus())) throw conflict("Only a draft can be published.");
        checkPublishable(o, true);
        o.setStatus("PUBLISHED");
        o.setPublishedAt(Instant.now());
        o.setUpdatedAt(Instant.now());
        offerings.save(o);
        activity.log(me.id(), me.email(), "PROJECT_ANNOUNCEMENT_PUBLISHED", "project_offering:" + id, o.getTitle());
        return o;
    }

    /** Cancelled, never deleted: who joined, and why it stopped, stay on record. */
    public ProjectOffering cancel(AuthUser me, String id, String reason) {
        ProjectOffering o = offerings.findById(id).orElseThrow(this::notFound);
        if (reason == null || reason.isBlank()) throw bad("Say why the project is cancelled. Learners who joined will see it.");
        if ("CANCELLED".equals(o.getStatus()) || "COMPLETED".equals(o.getStatus())) {
            throw conflict("This project is already " + o.getStatus().toLowerCase() + ".");
        }
        o.setStatus("CANCELLED");
        o.setCancelReason(reason.trim());
        o.setUpdatedAt(Instant.now());
        offerings.save(o);
        activity.log(me.id(), me.email(), "PROJECT_ANNOUNCEMENT_CANCELLED", "project_offering:" + id, reason.trim());
        return o;
    }

    private void checkPublishable(ProjectOffering o, boolean freshPublish) {
        List<String> missing = new ArrayList<>();
        if (blank(o.getSummary())) missing.add("a short description");
        if (o.getStartDate() == null) missing.add("the start date");
        if (o.getApplyBy() == null) missing.add("the application closing date");
        if (o.getMentorIds().isEmpty()) missing.add("at least one mentor");
        if (!missing.isEmpty()) throw bad("Before publishing, add " + String.join(", ", missing) + ".");
        LocalDate start = LocalDate.parse(o.getStartDate());
        LocalDate applyBy = LocalDate.parse(o.getApplyBy());
        if (applyBy.isAfter(start.plusDays(6))) {
            throw bad("Applications must close by the end of week one (" + start.plusDays(6) + " at the latest).");
        }
        if (freshPublish && applyBy.isBefore(today())) {
            throw bad("The application closing date has already passed. Move it to today or later.");
        }
    }

    /* ======================================================= people, staff side */

    /** Everyone with a record on this project: joined, permitted, removed. */
    public List<Map<String, Object>> people(AuthUser me, String id) {
        ProjectOffering o = staffOffering(me, id);
        List<ProjectApplication> apps = applications.findByOfferingId(o.getId());
        return personRows(List.of(o), apps);
    }

    /**
     * Learners matching a name, email or login ID, with whether each could apply now.
     * Ten at most; for giving permission to apply.
     */
    public List<Map<String, Object>> findLearners(AuthUser me, String id, String q) {
        ProjectOffering o = staffOffering(me, id);
        if (q == null || q.trim().length() < 2) return List.of();
        String rx = AdminQueries.literal(q.trim());
        Query uq = new Query(new Criteria().andOperator(
                Criteria.where("role").is(User.Role.LEARNER),
                new Criteria().orOperator(
                        Criteria.where("fullName").regex(rx, "i"),
                        Criteria.where("email").regex(rx, "i"),
                        Criteria.where("loginId").regex(rx, "i")))).limit(10);
        List<User> found = mongo.find(uq, User.class);
        if (found.isEmpty()) return List.of();
        Map<String, User> byUser = new HashMap<>();
        found.forEach(u -> byUser.put(u.getId(), u));
        List<Learner> ls = mongo.find(new Query(Criteria.where("userId").in(byUser.keySet())), Learner.class);
        Map<String, String> batchNames = batchNames(ls);
        List<Map<String, Object>> out = new ArrayList<>();
        for (Learner l : ls) {
            User u = byUser.get(l.getUserId());
            ProjectApplication a = applications.findByOfferingIdAndLearnerId(o.getId(), l.getId()).orElse(null);
            List<Map<String, Object>> pre = prerequisiteRows(o, l.getId());
            Map<String, Object> r = new LinkedHashMap<>();
            r.put("learnerId", l.getId());
            r.put("name", nameOf(u));
            r.put("email", u.getEmail());
            r.put("track", l.getTrackType() == null ? null : l.getTrackType().name());
            r.put("batch", batchNames.get(l.getBatchId()));
            r.put("modulesComplete", mandatoryComplete(pre));
            r.put("status", a == null ? null : a.getStatus());
            r.put("permitted", a != null && a.isPermitted());
            out.add(r);
        }
        return out;
    }

    /** Let a learner apply without every mandatory module completed, or back in after removal. */
    public Map<String, Object> permit(AuthUser me, String id, String learnerId, String reason) {
        ProjectOffering o = staffOffering(me, id);
        if (reason == null || reason.isBlank()) throw bad("Say why this learner may apply. It is kept on their record.");
        if (!"PUBLISHED".equals(o.getStatus())) throw conflict("Permission can only be given on a published project.");
        Learner l = learners.findById(learnerId).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "No such learner."));
        ProjectApplication a = applications.findByOfferingIdAndLearnerId(o.getId(), l.getId()).orElse(null);
        if (a == null) {
            a = new ProjectApplication();
            a.setOfferingId(o.getId());
            a.setLearnerId(l.getId());
            a.setStatus("PERMITTED");
        } else if ("JOINED".equals(a.getStatus())) {
            throw conflict("This learner has already joined.");
        }
        a.setPermitted(true);
        a.setPermittedBy(me.id());
        a.setPermittedByName(me.name());
        a.setPermitReason(reason.trim());
        a.setPermittedAt(Instant.now());
        if ("REMOVED".equals(a.getStatus())) a.setRejoinAllowed(true);
        a.getEvents().add(new ProjectApplication.Event("PERMITTED", me.id(), me.name(), reason.trim()));
        saveApplication(a);
        activity.log(me.id(), me.email(), "PROJECT_PERMISSION_GIVEN", "project_offering:" + o.getId(),
                "learner " + l.getId() + ": " + reason.trim());
        return Map.of("ok", true);
    }

    /** Withdraw a permission given by mistake, as long as the learner has not used it. */
    public Map<String, Object> revokePermission(AuthUser me, String id, String learnerId, String reason) {
        ProjectOffering o = staffOffering(me, id);
        ProjectApplication a = applications.findByOfferingIdAndLearnerId(o.getId(), learnerId)
                .orElseThrow(() -> conflict("This learner has no permission to withdraw."));
        if (!a.isPermitted() || "JOINED".equals(a.getStatus())) {
            throw conflict("Only an unused permission can be withdrawn.");
        }
        a.setPermitted(false);
        a.setRejoinAllowed(false);
        /* never applied: back to no standing at all (a removed learner stays removed) */
        if ("PERMITTED".equals(a.getStatus())) a.setStatus("NONE");
        a.getEvents().add(new ProjectApplication.Event("PERMISSION_WITHDRAWN", me.id(), me.name(), trim(reason)));
        saveApplication(a);
        activity.log(me.id(), me.email(), "PROJECT_PERMISSION_WITHDRAWN", "project_offering:" + o.getId(),
                "learner " + learnerId);
        return Map.of("ok", true);
    }

    /** Take a learner off the project. Their record stays; they may come back only as the project allows. */
    public Map<String, Object> remove(AuthUser me, String id, String learnerId, String reason) {
        ProjectOffering o = staffOffering(me, id);
        if (reason == null || reason.isBlank()) throw bad("Say why the learner is removed. They will see it.");
        ProjectApplication a = applications.findByOfferingIdAndLearnerId(o.getId(), learnerId)
                .orElseThrow(() -> conflict("This learner has not joined."));
        if (!"JOINED".equals(a.getStatus())) throw conflict("Only a learner who has joined can be removed.");
        a.setStatus("REMOVED");
        a.setRemovedAt(Instant.now());
        a.setRemovedBy(me.id());
        a.setRemovedByName(me.name());
        a.setRemoveReason(reason.trim());
        a.setRejoinAllowed(false);
        a.setPermitted(false);
        a.getEvents().add(new ProjectApplication.Event("REMOVED", me.id(), me.name(), reason.trim()));
        saveApplication(a);
        activity.log(me.id(), me.email(), "PROJECT_LEARNER_REMOVED", "project_offering:" + o.getId(),
                "learner " + learnerId + ": " + reason.trim());
        return Map.of("ok", true);
    }

    /**
     * Every application on every project this person may see, as rows for the
     * "Download all applicants" sheet.
     */
    public List<Map<String, Object>> applicantSheet(AuthUser me) {
        List<ProjectOffering> list = isStaffAdmin(me)
                ? offerings.findByStatusInOrderByCreatedAtDesc(List.of("DRAFT", "PUBLISHED", "CANCELLED", "COMPLETED"))
                : offerings.findByMentorIdsOrderByCreatedAtDesc(me.id());
        if (list.isEmpty()) return List.of();
        List<ProjectApplication> apps = applications.findByOfferingIdIn(list.stream().map(ProjectOffering::getId).toList());
        return personRows(list, apps);
    }

    private List<Map<String, Object>> personRows(List<ProjectOffering> list, List<ProjectApplication> apps) {
        if (apps.isEmpty()) return List.of();
        Map<String, ProjectOffering> byId = new HashMap<>();
        list.forEach(o -> byId.put(o.getId(), o));
        Map<String, Learner> ls = new HashMap<>();
        learners.findAllById(apps.stream().map(ProjectApplication::getLearnerId).distinct().toList())
                .forEach(l -> ls.put(l.getId(), l));
        Map<String, User> us = new HashMap<>();
        users.findAllById(ls.values().stream().map(Learner::getUserId).filter(Objects::nonNull).distinct().toList())
                .forEach(u -> us.put(u.getId(), u));
        Map<String, String> batchNames = batchNames(ls.values());
        List<Map<String, Object>> out = new ArrayList<>();
        for (ProjectApplication a : apps) {
            ProjectOffering o = byId.get(a.getOfferingId());
            Learner l = ls.get(a.getLearnerId());
            User u = l == null ? null : us.get(l.getUserId());
            Map<String, Object> r = new LinkedHashMap<>();
            r.put("offeringId", a.getOfferingId());
            r.put("project", o == null ? null : o.getTitle());
            r.put("category", o == null ? null : o.getCategory());
            r.put("learnerId", a.getLearnerId());
            r.put("name", u == null ? "Unknown learner" : nameOf(u));
            r.put("email", u == null ? null : u.getEmail());
            r.put("phone", u == null ? null : u.getPhone());
            r.put("track", l == null || l.getTrackType() == null ? null : l.getTrackType().name());
            r.put("batch", l == null ? null : batchNames.get(l.getBatchId()));
            r.put("status", a.getStatus());
            r.put("joinedAt", a.getJoinedAt());
            r.put("joinedOnPermission", a.isJoinedOnPermission());
            r.put("permitted", a.isPermitted());
            r.put("permitReason", a.getPermitReason());
            r.put("permittedBy", a.getPermittedByName());
            r.put("why", a.getWhy());
            r.put("understanding", a.getUnderstanding());
            r.put("similarWork", a.getSimilarWork());
            r.put("removedAt", a.getRemovedAt());
            r.put("removeReason", a.getRemoveReason());
            r.put("removedBy", a.getRemovedByName());
            out.add(r);
        }
        out.sort(Comparator.comparing((Map<String, Object> r) -> String.valueOf(r.get("project")))
                .thenComparing(r -> String.valueOf(r.get("name")).toLowerCase()));
        return out;
    }

    /* =========================================================== learner side */

    /** Every published project, plus any other this learner has a record on. */
    public List<Map<String, Object>> listForLearner(String learnerId) {
        Map<String, ProjectApplication> mine = new HashMap<>();
        applications.findByLearnerId(learnerId).forEach(a -> mine.put(a.getOfferingId(), a));
        List<Map<String, Object>> out = new ArrayList<>();
        for (ProjectOffering o : offerings.findByStatusInOrderByCreatedAtDesc(LEARNER_VISIBLE)) {
            ProjectApplication a = mine.get(o.getId());
            if (!"PUBLISHED".equals(o.getStatus()) && a == null) continue;
            Map<String, Object> v = summary(o);
            List<Map<String, Object>> pre = prerequisiteRows(o, learnerId);
            v.put("mentors", mentorRows(o));
            v.put("eligibility", eligibility(o, a, pre));
            v.put("my", mine(a));
            out.add(v);
        }
        return out;
    }

    public Map<String, Object> oneForLearner(String learnerId, String id) {
        ProjectOffering o = offerings.findById(id).orElseThrow(this::notFound);
        ProjectApplication a = applications.findByOfferingIdAndLearnerId(id, learnerId).orElse(null);
        if (!"PUBLISHED".equals(o.getStatus()) && a == null) throw notFound();
        if (!LEARNER_VISIBLE.contains(o.getStatus())) throw notFound();
        Map<String, Object> v = full(o);
        List<Map<String, Object>> pre = prerequisiteRows(o, learnerId);
        v.put("prerequisiteModules", pre);
        v.put("mentors", mentorRows(o));
        v.put("eligibility", eligibility(o, a, pre));
        v.put("my", mine(a));
        Learner l = learners.findById(learnerId).orElse(null);
        User u = l == null ? null : users.findById(l.getUserId()).orElse(null);
        if (u != null) {
            v.put("me", Map.of("name", nameOf(u), "email", String.valueOf(u.getEmail()),
                    "phone", u.getPhone() == null ? "" : u.getPhone()));
        }
        return v;
    }

    /** Apply, which for an eligible learner is joining. Every rule is checked here, not trusted from the page. */
    public Map<String, Object> apply(String learnerId, String id, Map<String, String> body) {
        ProjectOffering o = offerings.findById(id).orElseThrow(this::notFound);
        ProjectApplication a = applications.findByOfferingIdAndLearnerId(id, learnerId).orElse(null);
        Map<String, Object> e = eligibility(o, a, prerequisiteRows(o, learnerId));
        if (!Boolean.TRUE.equals(e.get("canApply"))) {
            throw conflict(String.valueOf(e.get("message")));
        }
        if (body == null) body = Map.of();
        String why = trim(body.get("why"));
        if (why == null || why.length() < 10) throw bad("Tell us in a sentence or two why you want to join.");
        if (a == null) {
            a = new ProjectApplication();
            a.setOfferingId(id);
            a.setLearnerId(learnerId);
        }
        boolean onPermission = !Boolean.TRUE.equals(e.get("modulesComplete"));
        boolean back = "REMOVED".equals(a.getStatus());
        a.setStatus("JOINED");
        a.setWhy(why);
        a.setUnderstanding(trim(body.get("understanding")));
        a.setSimilarWork(trim(body.get("similarWork")));
        a.setJoinedOnPermission(onPermission);
        a.setJoinedAt(Instant.now());
        a.setRejoinAllowed(false);
        a.getEvents().add(new ProjectApplication.Event(back ? "REJOINED" : "JOINED", null, null,
                onPermission ? "on permission" : "modules complete"));
        saveApplication(a);
        return Map.of("ok", true, "status", "JOINED");
    }

    /* ================================================================ rules */

    /**
     * Whether this learner can apply now, and if not, the one reason to show them.
     * The same answer the apply call enforces.
     */
    private Map<String, Object> eligibility(ProjectOffering o, ProjectApplication a, List<Map<String, Object>> pre) {
        boolean modulesComplete = mandatoryComplete(pre);
        boolean permitted = a != null && a.isPermitted();
        String status = a == null ? null : a.getStatus();
        LocalDate applyBy = o.getApplyBy() == null ? null : LocalDate.parse(o.getApplyBy());
        boolean windowOpen = "PUBLISHED".equals(o.getStatus()) && applyBy != null && !today().isAfter(applyBy);

        boolean can;
        String message;
        if ("JOINED".equals(status)) {
            can = false; message = "You have joined this project.";
        } else if ("CANCELLED".equals(o.getStatus())) {
            can = false; message = "This project was cancelled.";
        } else if (!windowOpen) {
            can = false; message = "Applications closed on " + o.getApplyBy() + ".";
        } else if ("REMOVED".equals(status) && !o.isAllowRejoin() && !a.isRejoinAllowed()) {
            can = false; message = "You were removed from this project. Ask one of its mentors if you would like to come back.";
        } else if (modulesComplete || permitted) {
            can = true;
            message = modulesComplete ? "You can apply." : "You can apply: you have been given permission.";
        } else {
            can = false;
            message = "Not eligible yet. Complete the mandatory modules below, or ask a mentor for permission to apply.";
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("canApply", can);
        out.put("message", message);
        out.put("modulesComplete", modulesComplete);
        out.put("permitted", permitted);
        out.put("applicationsOpen", windowOpen);
        return out;
    }

    private static boolean mandatoryComplete(List<Map<String, Object>> pre) {
        return pre.stream().filter(r -> Boolean.TRUE.equals(r.get("mandatory")))
                .allMatch(r -> Boolean.TRUE.equals(r.get("complete")));
    }

    /** The project's modules with this learner's completion (or none, for staff). */
    private List<Map<String, Object>> prerequisiteRows(ProjectOffering o, String learnerId) {
        List<String> ids = o.getPrerequisites().stream().map(ProjectOffering.Prerequisite::getModuleId).toList();
        Map<String, Map<String, Object>> done = learnerService.moduleCompletion(learnerId, ids);
        List<Map<String, Object>> out = new ArrayList<>();
        for (ProjectOffering.Prerequisite p : o.getPrerequisites()) {
            Map<String, Object> r = new LinkedHashMap<>(done.getOrDefault(p.getModuleId(), Map.of("moduleId", p.getModuleId())));
            /* with the project's switch off, nothing blocks: every module reads as recommended */
            r.put("mandatory", p.isMandatory() && o.isModulesRequired());
            if (learnerId == null) { r.remove("done"); r.remove("complete"); }
            out.add(r);
        }
        return out;
    }

    /* ================================================================ views */

    private Map<String, Object> summary(ProjectOffering o) {
        Map<String, Object> v = new LinkedHashMap<>();
        v.put("id", o.getId());
        v.put("title", o.getTitle());
        v.put("category", o.getCategory());
        v.put("summary", o.getSummary());
        v.put("startDate", o.getStartDate());
        v.put("applyBy", o.getApplyBy());
        v.put("status", o.getStatus());
        v.put("cancelReason", o.getCancelReason());
        v.put("mentorIds", o.getMentorIds());
        v.putAll(calendar(o));
        v.put("publishedAt", o.getPublishedAt());
        return v;
    }

    private Map<String, Object> full(ProjectOffering o) {
        Map<String, Object> v = summary(o);
        v.put("weeks", weekRows(o));
        v.put("prerequisites", o.getPrerequisites());
        v.put("allowRejoin", o.isAllowRejoin());
        v.put("modulesRequired", o.isModulesRequired());
        return v;
    }

    /**
     * Where the project is in its calendar: weeks one to five, then two weeks for
     * submissions only, then closed. Worked out from the start date every time, so
     * nothing has to flip it.
     */
    private Map<String, Object> calendar(ProjectOffering o) {
        Map<String, Object> v = new LinkedHashMap<>();
        v.put("weeksCount", ProjectOffering.PROJECT_WEEKS);
        if (o.getStartDate() == null) { v.put("phase", "UNSCHEDULED"); return v; }
        LocalDate start = LocalDate.parse(o.getStartDate());
        LocalDate projectEnd = start.plusWeeks(ProjectOffering.PROJECT_WEEKS).minusDays(1);
        LocalDate submitEnd = projectEnd.plusWeeks(ProjectOffering.SUBMISSION_WEEKS);
        v.put("projectEnds", projectEnd.toString());
        v.put("submissionsClose", submitEnd.toString());
        LocalDate t = today();
        String phase;
        Integer week = null;
        if (t.isBefore(start)) phase = "UPCOMING";
        else if (!t.isAfter(projectEnd)) { phase = "RUNNING"; week = (int) (ChronoUnit.DAYS.between(start, t) / 7) + 1; }
        else if (!t.isAfter(submitEnd)) phase = "SUBMISSIONS";
        else phase = "CLOSED";
        v.put("phase", phase);
        v.put("currentWeek", week);
        return v;
    }

    private List<Map<String, Object>> weekRows(ProjectOffering o) {
        LocalDate start = o.getStartDate() == null ? null : LocalDate.parse(o.getStartDate());
        List<Map<String, Object>> out = new ArrayList<>();
        for (ProjectOffering.Week w : o.getWeeks()) {
            Map<String, Object> r = new LinkedHashMap<>();
            r.put("number", w.getNumber());
            r.put("title", w.getTitle());
            r.put("agenda", w.getAgenda());
            if (start != null) {
                r.put("from", start.plusWeeks(w.getNumber() - 1L).toString());
                r.put("to", start.plusWeeks(w.getNumber()).minusDays(1).toString());
            }
            out.add(r);
        }
        return out;
    }

    private List<Map<String, Object>> mentorRows(ProjectOffering o) {
        List<Map<String, Object>> out = new ArrayList<>();
        for (User u : users.findAllById(o.getMentorIds())) out.add(Map.of("id", u.getId(), "name", nameOf(u)));
        return out;
    }

    private static Map<String, Object> mine(ProjectApplication a) {
        if (a == null) return null;
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("status", a.getStatus());
        m.put("permitted", a.isPermitted());
        m.put("joinedAt", a.getJoinedAt());
        m.put("joinedOnPermission", a.isJoinedOnPermission());
        m.put("removedAt", a.getRemovedAt());
        m.put("removeReason", a.getRemoveReason());
        return m;
    }

    /* ================================================================ helpers */

    private void saveApplication(ProjectApplication a) {
        try {
            applications.save(a);
        } catch (DuplicateKeyException e) {
            /* the same pair written twice at once: the first one stands */
            throw conflict("That was already done a moment ago. Refresh the page.");
        }
    }

    /** The offering, if this person may manage it: admins all, mentors their own. */
    private ProjectOffering staffOffering(AuthUser me, String id) {
        ProjectOffering o = offerings.findById(id).orElseThrow(this::notFound);
        if (!isStaffAdmin(me) && !o.getMentorIds().contains(me.id())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You are not a mentor on this project.");
        }
        return o;
    }

    private static boolean isStaffAdmin(AuthUser me) {
        return "ADMIN".equals(me.role()) || "SUPER_ADMIN".equals(me.role());
    }

    private Map<String, String> batchNames(Collection<Learner> ls) {
        Set<String> ids = new HashSet<>();
        ls.forEach(l -> { if (l.getBatchId() != null) ids.add(l.getBatchId()); });
        Map<String, String> out = new HashMap<>();
        if (!ids.isEmpty()) batches.findAllById(ids).forEach(b -> out.put(b.getId(), b.getName()));
        return out;
    }

    private static String nameOf(User u) {
        if (u == null) return "";
        return u.getFullName() != null && !u.getFullName().isBlank() ? u.getFullName() : u.getEmail();
    }

    private static LocalDate today() { return LocalDate.now(IST); }

    private static String dateOrNull(String s, String what) {
        if (s == null || s.isBlank()) return null;
        try {
            return LocalDate.parse(s.trim()).toString();
        } catch (DateTimeParseException e) {
            throw bad("The " + what + " is not a date.");
        }
    }

    private static String trim(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }

    private static boolean blank(String s) { return s == null || s.isBlank(); }

    private static ResponseStatusException bad(String m) { return new ResponseStatusException(HttpStatus.BAD_REQUEST, m); }
    private static ResponseStatusException conflict(String m) { return new ResponseStatusException(HttpStatus.CONFLICT, m); }
    private ResponseStatusException notFound() { return new ResponseStatusException(HttpStatus.NOT_FOUND, "No such project."); }
}
