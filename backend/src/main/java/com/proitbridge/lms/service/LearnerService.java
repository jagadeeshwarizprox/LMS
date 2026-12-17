package com.proitbridge.lms.service;

import com.proitbridge.lms.domain.*;
import com.proitbridge.lms.repo.*;
import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.aggregation.Aggregation;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.stream.Collectors;

@Service
public class LearnerService {

    private final MongoTemplate mongo;

    private final UserRepository users;
    private final LearnerRepository learners;
    private final BatchRepository batches;
    private final BundleRepository bundles;
    private final ModuleRepository modules;
    private final ChapterRepository chapters;
    private final TopicRepository topics;
    private final ProgressRepository progress;
    private final QuizQuestionRepository quizQuestions;
    private final QuizAttemptRepository quizAttempts;
    private final AssignmentRepository assignments;
    private final AssignmentService tasks;
    private final ProjectWorkRepository projects;
    private final IntakeFormRepository intakeForms;
    private final ResumeVersionRepository resumes;
    private final SlotRepository slots;
    private final BookingRepository bookings;
    private final ProgressCallRepository calls;
    private final MockRequestRepository mocks;
    private final AnnouncementRepository announcements;
    private final JobPostRepository jobs;
    private final CaseStudyRepository caseStudies;
    private final FeatureService featureService;
    private final OllamaService ai;
    private final ModuleRepository moduleRepo;
    private final RecordingRepository recordingRepo;
    private final MeetingService meetings;
    private final ChapterNoteRepository notes;
    private final SettingsService settings;
    private final ResourceService resourceService;
    private final RecordingService recordingService;
    private final WatchService watch;
    private final FormSectionRepository formSections;
    private final FormFieldRepository formFields;
    private final FileService fileService;
    private final ProgressSnapshotService snapshots;

    public LearnerService(UserRepository users, LearnerRepository learners, BatchRepository batches,
                          BundleRepository bundles, ModuleRepository modules, ChapterRepository chapters,
                          TopicRepository topics,
                          ProgressRepository progress, QuizQuestionRepository quizQuestions,
                          QuizAttemptRepository quizAttempts, AssignmentRepository assignments,
                          ProjectWorkRepository projects, IntakeFormRepository intakeForms,
                          ResumeVersionRepository resumes, SlotRepository slots,
                          BookingRepository bookings, ProgressCallRepository calls,
                          MockRequestRepository mocks, AnnouncementRepository announcements,
                          JobPostRepository jobs, CaseStudyRepository caseStudies,
                          FeatureService featureService, OllamaService ai,
                          RecordingRepository recordingRepo, MeetingService meetings,
                          ChapterNoteRepository notes, SettingsService settings,
                          ResourceService resourceService, RecordingService recordingService,
                          WatchService watch, FormSectionRepository formSections,
                          FormFieldRepository formFields, FileService fileService,
                          AssignmentService tasks, ProgressSnapshotService snapshots,
                          MongoTemplate mongo) {
        this.mongo = mongo;
        this.users = users; this.learners = learners; this.batches = batches; this.bundles = bundles;
        this.modules = modules; this.chapters = chapters; this.topics = topics;
        this.progress = progress;
        this.quizQuestions = quizQuestions; this.quizAttempts = quizAttempts;
        this.assignments = assignments; this.tasks = tasks;
        this.projects = projects; this.intakeForms = intakeForms;
        this.resumes = resumes; this.slots = slots; this.bookings = bookings; this.calls = calls;
        this.mocks = mocks; this.announcements = announcements; this.jobs = jobs;
        this.caseStudies = caseStudies; this.featureService = featureService;
        this.ai = ai; this.moduleRepo = modules;
        this.recordingRepo = recordingRepo; this.meetings = meetings; this.notes = notes;
        this.settings = settings; this.resourceService = resourceService;
        this.recordingService = recordingService; this.watch = watch;
        this.formSections = formSections;
        this.formFields = formFields;
        this.fileService = fileService;
        this.snapshots = snapshots;
    }

    public Learner require(String userId) {
        return learners.findByUserId(userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.FORBIDDEN,
                        "This account is not a learner account."));
    }

    /* ---------------------------------------------------------------- dashboard */

    /** The walkthrough, whatever an admin has pointed the setting at. */
    private Map<String, Object> prereqVideo() {
        String ref = settings.get("onboarding.prereqVideoRef", "");
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("title", settings.get("onboarding.prereqTitle", "How this LMS works"));
        m.put("videoRef", ref);
        m.put("set", !ref.isBlank());
        return m;
    }

    public Map<String, Object> dashboard(String userId) {
        Learner l = require(userId);
        User u = users.findById(l.getUserId()).orElseThrow();
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("learner", learnerView(l, u));
        out.put("gates", gates(l));
        out.put("features", featureService.resolve(l));
        out.put("roadmap", roadmap(l, true));
        out.put("stats", stats(l));
        out.put("prereqVideo", prereqVideo());
        /* started and not finished, so the roadmap can offer it back */
        out.put("continueWatching", watch.continueWatching(l.getId(), 4));
        if (l.getTrackType() == Learner.TrackType.BATCH && l.getBatchId() != null) {
            out.put("batch", batchView(l));
        }
        return out;
    }

    public Map<String, Object> learnerView(Learner l, User u) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", l.getId());
        m.put("name", u.getFullName());
        m.put("email", u.getEmail());
        /* the information form fills these from the record rather than asking again */
        m.put("phone", u.getPhone());
        m.put("whatsapp", u.getWhatsapp());
        m.put("trackType", l.getTrackType());
        m.put("bundle", l.getBundleId() == null ? null :
                bundles.findById(l.getBundleId()).map(Bundle::getName).orElse(null));
        m.put("mentor", l.getMentorId() == null ? null :
                users.findById(l.getMentorId()).map(User::getFullName).orElse(null));
        m.put("mentorEmail", l.getMentorId() == null ? null :
                users.findById(l.getMentorId()).map(User::getEmail).orElse(null));
        m.put("joinedOn", l.getJoinedOn());
        m.put("whatsappGroupLink", l.getWhatsappGroupLink());
        m.put("guideVideoWatched", l.isGuideVideoWatched());
        m.put("modulesUnlocked", l.modulesUnlocked(inductionCounts(l)));
        return m;
    }

    /** Whether the induction blocks this learner, which is the induction_gate toggle. */
    private boolean inductionCounts(Learner l) {
        /* an install that predates this key must keep gating, not silently stop */
        return featureService.allowedUnlessConfiguredOff(l, "induction_gate");
    }

    public Map<String, Object> gates(Learner l) {
        Map<String, Object> g = new LinkedHashMap<>();
        g.put("form", l.isGateFormDone());
        g.put("prereq", l.isGatePrereqDone());
        g.put("call", l.isGateCallDone());
        g.put("induction", l.getTrackType() == Learner.TrackType.BATCH ? l.isInductionWatched() : null);
        g.put("allDone", l.gatesCleared(inductionCounts(l)));
        /* when onboarding is not enforced these are a checklist rather than a wall, and
           the rail has to say so or it reads as broken */
        g.put("enforced", com.proitbridge.lms.domain.GatePolicy.onboardingRequired());
        return g;
    }

    /* ---------------------------------------------------------------- roadmap */

    /**
     * The roadmap is visible from first login so the learner can see what is ahead,
     * but nothing is playable until every gate is cleared. Modules run in bundle order,
     * In the order the course sets, and each opens when the one before it is finished.
     */
    /**
     * The learner's course, and only if it has been published.
     *
     * {@code Bundle.published} was written by the publish button and shown on the super
     * admin list, and then nothing anywhere read it. A course still being authored was
     * served to learners in full: half written chapters, topics with no video, and quiz
     * questions the model had drafted and nobody had reviewed. Publishing meant nothing,
     * which is worse than having no publish step at all, because the person pressing the
     * button believed it was doing something.
     *
     * Every path a learner reaches content through goes past here, so there is one answer
     * rather than three that drift.
     */
    private Bundle publishedCourseFor(Learner l) {
        if (l == null || l.getBundleId() == null) return null;
        return bundles.findById(l.getBundleId()).filter(Bundle::isPublished).orElse(null);
    }

    /**
     * A course's modules in the order a learner meets them: those open before onboarding
     * first, then the rest as the course lists them. One read for all of them.
     *
     * The course's own list is left alone; this is only the order it is walked in, so a
     * course whose prerequisites module was added last still puts it first for learners.
     */
    public List<CourseModule> roadmapModules(Bundle bundle) {
        if (bundle == null || bundle.getModuleIds() == null || bundle.getModuleIds().isEmpty()) return List.of();
        Map<String, CourseModule> byId = new HashMap<>();
        modules.findAllById(bundle.getModuleIds()).forEach(m -> byId.put(m.getId(), m));
        List<CourseModule> early = new ArrayList<>();
        List<CourseModule> rest = new ArrayList<>();
        for (String id : new LinkedHashSet<>(bundle.getModuleIds())) {
            CourseModule m = byId.get(id);
            if (m == null) continue;
            (m.isOpenBeforeOnboarding() ? early : rest).add(m);
        }
        early.addAll(rest);
        return early;
    }

    /**
     * Whether onboarding stands between this learner and this module: true when the gates
     * are still open and the module is not one that opens before them.
     */
    private boolean onboardingBlocks(Learner l, CourseModule m) {
        return !l.modulesUnlocked(inductionCounts(l)) && (m == null || !m.isOpenBeforeOnboarding());
    }

    private void requireOnboardingFor(Learner l, Chapter c) {
        CourseModule m = c.getModuleId() == null ? null : moduleRepo.findById(c.getModuleId()).orElse(null);
        if (onboardingBlocks(l, m)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN,
                    "Finish onboarding to open your modules.");
        }
    }

    /** The whole course, locked or not: what mentors and the rules read. */
    public List<Map<String, Object>> roadmap(Learner l) {
        return roadmap(l, false);
    }

    /**
     * The course as a learner sees it. hideUntilOnboarded: while onboarding still blocks
     * the course, only modules that open before onboarding are listed at all; the rest
     * appear, after them, once onboarding is done.
     */
    public List<Map<String, Object>> roadmap(Learner l, boolean hideUntilOnboarded) {
        Bundle bundle = publishedCourseFor(l);
        if (bundle == null) return List.of();
        Map<String, Progress> byChapter = progress.findByLearnerId(l.getId()).stream()
                .collect(Collectors.toMap(Progress::getChapterId, p -> p, (a, b) -> a));
        boolean gatesCleared = l.modulesUnlocked(inductionCounts(l));
        boolean previousComplete = true;
        String previousName = null;     // the first module not yet complete, which holds the rest
        String lastName = null;         // the module just before this one
        List<Map<String, Object>> out = new ArrayList<>();

        for (CourseModule t : roadmapModules(bundle)) {
            String moduleId = t.getId();
            /* a module still being written is not on anybody's roadmap */
            if (!t.isPublished()) continue;
            /* before onboarding, the learner is shown only what they can study now */
            if (hideUntilOnboarded && !gatesCleared && !t.isOpenBeforeOnboarding()) continue;
            List<Chapter> chs = chapters.findByModuleIdOrderByPositionAsc(moduleId).stream()
                    .filter(Chapter::isPublished)
                    .toList();
            boolean gateOk = gatesCleared || t.isOpenBeforeOnboarding();
            /* prerequisites module: videos and attachments only, test, teach back and
               assignment never shown */
            boolean prereq = t.isOpenBeforeOnboarding();
            /*
             * "Learning order: any order" (the default): once onboarding is done every
             * module, chapter and video is open, and a chapter completes on its videos plus
             * "Mark as completed". A prerequisites module always works that way. With the
             * setting off, modules, chapters and videos open one after another as before.
             */
            boolean anyOrder = GatePolicy.anyOrder();
            boolean freeOrder = prereq || anyOrder;
            boolean moduleOpen = gateOk && (anyOrder || previousComplete);
            int done = 0;
            List<Map<String, Object>> chapterViews = new ArrayList<>();
            boolean prevChapterDone = true;
            for (Chapter c : chs) {
                Progress p = byChapter.get(c.getId());
                List<Topic> ts = topics.findByChapterIdOrderByPositionAsc(c.getId()).stream()
                        .filter(Topic::isActive).toList();
                boolean complete = chapterComplete(c, p, ts, prereq, freeOrder);
                if (complete) done++;

                /* topics inside a chapter open in order too, but only against each
                   other. Nothing inside a chapter waits on anything outside it. */
                List<Map<String, Object>> topicViews = new ArrayList<>();
                boolean prevTopicDone = true;
                for (Topic tp : ts) {
                    boolean seen = p != null && p.getWatchedTopicIds().contains(tp.getId());
                    Map<String, Object> item = new LinkedHashMap<>();
                    item.put("id", tp.getId());
                    item.put("title", tp.getTitle());
                    item.put("position", tp.getPosition());
                    item.put("durationMin", tp.getDurationMin());
                    item.put("watched", seen);
                    item.put("locked", !(moduleOpen && (freeOrder || (prevChapterDone && prevTopicDone))));
                    topicViews.add(item);
                    prevTopicDone = seen;
                }

                Map<String, Object> cv = new LinkedHashMap<>();
                cv.put("id", c.getId());
                cv.put("title", c.getTitle());
                cv.put("position", c.getPosition());
                cv.put("durationMin", ts.stream().mapToInt(Topic::getDurationMin).sum());
                cv.put("topics", topicViews);
                cv.put("topicsWatched", p == null ? 0 : (int) ts.stream()
                        .filter(x -> p.getWatchedTopicIds().contains(x.getId())).count());
                cv.put("watched", p != null && p.isWatched());
                cv.put("hasTest", !prereq && c.getTest().isEnabled());
                cv.put("hasTeachback", !prereq && c.getTeachback().isEnabled());
                cv.put("hasAssignment", !prereq && c.getAssignment().isEnabled());
                /* complete on videos plus "Mark as completed" */
                cv.put("markRule", freeOrder);
                cv.put("quizScore", p == null ? null : p.getQuizScore());
                cv.put("conceptCheckScore", p == null ? null : p.getConceptCheckScore());
                cv.put("taskStatus", p == null ? "NOT_STARTED" : p.getTaskStatus());
                cv.put("complete", complete);
                /* every video watched, waiting only on the learner's "Mark as completed" */
                cv.put("needsMark", freeOrder && !complete && !ts.isEmpty() && p != null
                        && p.getMarkedCompleteAt() == null
                        && ts.stream().allMatch(x -> p.getWatchedTopicIds().contains(x.getId())));
                cv.put("locked", !(moduleOpen && (freeOrder || prevChapterDone)));
                chapterViews.add(cv);
                prevChapterDone = complete;
            }
            Map<String, Object> tv = new LinkedHashMap<>();
            tv.put("moduleId", t.getId());
            tv.put("code", t.getCode());
            tv.put("name", t.getName());
            tv.put("slug", t.getSlug());
            tv.put("chapters", chapterViews);
            tv.put("total", chs.size());
            tv.put("done", done);
            tv.put("openBeforeOnboarding", t.isOpenBeforeOnboarding());
            tv.put("locked", !moduleOpen);
            tv.put("lockReason", !gateOk ? "Finish onboarding to open your modules."
                    : (!anyOrder && !previousComplete
                        ? (previousName != null && previousName.equals(lastName)
                            ? "Opens when " + previousName + " is complete."
                            : "Opens when the module before it is complete.")
                        : null));
            out.add(tv);
            boolean thisComplete = !chs.isEmpty() && done == chs.size();
            if (previousComplete && !thisComplete) previousName = t.getName();
            previousComplete = previousComplete && thisComplete;
            lastName = t.getName();
        }
        return out;
    }

    /**
     * Whether a learner has completed each of the given modules, by the same rule the
     * roadmap uses: every published chapter of the module complete (in any order, its
     * videos watched and "Mark as completed" pressed). A module that is unpublished, or
     * has no published chapter, is not complete.
     *
     * Bulk reads: the modules, their chapters, those chapters' topics and this learner's
     * progress rows, once each. Used for project eligibility.
     *
     * @return moduleId to {name, done, total, complete}, in the order asked
     */
    public Map<String, Map<String, Object>> moduleCompletion(String learnerId, Collection<String> moduleIds) {
        Map<String, Map<String, Object>> out = new LinkedHashMap<>();
        if (moduleIds == null || moduleIds.isEmpty()) return out;
        Map<String, CourseModule> mods = new HashMap<>();
        moduleRepo.findAllById(moduleIds).forEach(m -> mods.put(m.getId(), m));
        List<Chapter> chs = chapters.findByModuleIdIn(moduleIds).stream()
                .filter(Chapter::isPublished).toList();
        Map<String, List<Topic>> topicsByChapter = new HashMap<>();
        if (!chs.isEmpty()) {
            for (Topic t : topics.findByChapterIdIn(chs.stream().map(Chapter::getId).toList())) {
                if (t.isActive()) topicsByChapter.computeIfAbsent(t.getChapterId(), k -> new ArrayList<>()).add(t);
            }
        }
        Map<String, Progress> byChapter = new HashMap<>();
        if (learnerId != null) {
            for (Progress p : progress.findByLearnerId(learnerId)) byChapter.put(p.getChapterId(), p);
        }
        boolean anyOrder = GatePolicy.anyOrder();
        for (String id : moduleIds) {
            CourseModule m = mods.get(id);
            int total = 0, done = 0;
            if (m != null && m.isPublished()) {
                boolean prereq = m.isOpenBeforeOnboarding();
                for (Chapter c : chs) {
                    if (!id.equals(c.getModuleId())) continue;
                    total++;
                    List<Topic> ts = topicsByChapter.getOrDefault(c.getId(), List.of());
                    if (chapterComplete(c, byChapter.get(c.getId()), ts, prereq, prereq || anyOrder)) done++;
                }
            }
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("moduleId", id);
            row.put("name", m == null ? "A module that no longer exists" : m.getName());
            row.put("done", done);
            row.put("total", total);
            row.put("complete", total > 0 && done == total);
            out.put(id, row);
        }
        return out;
    }

    /**
     * A chapter is finished when every topic in it has been watched and the three things
     * that are switched on have been done. A chapter with no topics is never finished,
     * because an empty chapter is a content gap, not a free pass.
     */
    private boolean chapterComplete(Chapter c, Progress p, List<Topic> ts, boolean videoOnly,
                                    boolean markRule) {
        /*
         * Any order (the default) and prerequisites: every video watched and the learner's
         * "Mark as completed". The test, teach back and assignment are recorded but do not
         * decide it. A chapter with nothing to watch holds nothing up.
         */
        if (markRule || videoOnly) {
            if (ts.isEmpty()) return true;
            if (p == null || p.getMarkedCompleteAt() == null) return false;
            return ts.stream().allMatch(t -> p.getWatchedTopicIds().contains(t.getId()));
        }
        /* step by step order (the setting off): videos, then whichever of the three are on */
        if (p == null || ts.isEmpty()) return false;
        for (Topic t : ts) {
            if (!p.getWatchedTopicIds().contains(t.getId())) return false;
        }
        /* a score is not a pass: the chapter's own pass mark is what opens the next one */
        if (c.getTest().isEnabled()
                && (p.getQuizScore() == null || p.getQuizScore() < c.getTest().getPassMark())) return false;
        /*
         * An ungraded answer still counts, because the learner did the work and the model
         * being down is not their fault. It is flagged pending so a mentor can see it.
         */
        if (c.getTeachback().isEnabled()
                && p.getConceptCheckScore() == null && !p.isConceptCheckPending()) return false;
        /*
         * lockNext, finally read.
         *
         * It sat on the chapter, editable, consulted by nothing, while this line blocked
         * the next chapter on an approved task regardless — so the switch was a lie in
         * both directions. With it off, handing the work in is enough to move on and the
         * mentor marks it in their own time; waiting days on a review queue to carry on
         * studying is the wrong incentive to build in.
         */
        if (c.getAssignment().isEnabled()) {
            String st = p.getTaskStatus();
            if (c.getAssignment().isLockNext()) {
                if (!"APPROVED".equals(st)) return false;
            } else if (!"APPROVED".equals(st) && !"SUBMITTED".equals(st) && !"CHANGES".equals(st)) {
                return false;
            }
        }
        return true;
    }

    /**
     * Where a learner has got to, as a percentage.
     *
     * This used to count whole chapters. A chapter is marked watched only when every one
     * of its topics is done, so a learner who sat through a full video in a five topic
     * chapter finished it, went back to My roadmap, and read nought per cent. They had
     * done real work and the product told them they had done none, which is the fastest
     * way to lose somebody in their first week.
     *
     * Topics are the unit a learner actually completes, so they are the unit counted.
     * The chapter flag still exists and still means all of it: nothing that gates on
     * completion has moved.
     *
     * A learner with no course, or one whose course has not been published, has no
     * denominator. That is reported as null rather than as zero, because "we have not
     * given you anything yet" and "you have not started" are different problems and only
     * one of them is the learner's.
     */
    public Map<String, Object> stats(Learner l) {
        /*
         * Read from the snapshot on the learner row, not recomputed.
         *
         * This was four or five queries per call, and the batch page called it for every
         * learner in the batch and on the course to print one rank. The computation, and
         * everything said above about why topics are the unit, now lives in
         * ProgressSnapshotService, which works it out when progress changes. The map is
         * the same keys and the same number types as ever: percent and avgQuiz are ints
         * (Math.round of a double is a long, and a Long cast to Integer once took out the
         * whole mentor roster), counts are longs.
         */
        return snapshots.stats(l);
    }

    /* ---------------------------------------------------------------- onboarding */

    public void markGuideWatched(String userId) {
        Learner l = require(userId);
        l.setGuideVideoWatched(true);
        learners.save(l);
    }

    public void markPrereqWatched(String userId) {
        Learner l = require(userId);
        l.setGatePrereqDone(true);
        learners.save(l);
    }

    public void markInductionWatched(String userId) {
        Learner l = require(userId);
        if (l.getTrackType() != Learner.TrackType.BATCH) return;
        /*
         * The induction has to have happened before anybody can have watched it.
         *
         * This used to set the flag, and clear the call gate with it, on a bare POST, so
         * a learner whose batch had not been inducted yet could open their modules by
         * calling the endpoint. The batch row is the record of the induction being held.
         */
        Batch b = l.getBatchId() == null || l.getBatchId().isBlank() ? null
                : batches.findById(l.getBatchId()).orElse(null);
        if (b == null || !b.isInductionDone()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Your batch induction has not been held yet. It opens once your mentor marks it done.");
        }
        l.setInductionWatched(true);
        l.setGateCallDone(true);
        learners.save(l);
    }

    public IntakeForm intake(String userId) {
        Learner l = require(userId);
        return intakeForms.findByLearnerId(l.getId()).orElseGet(() -> {
            IntakeForm f = new IntakeForm();
            f.setLearnerId(l.getId());
            return intakeForms.save(f);
        });
    }

    /**
     * The questions, as configured.
     *
     * The learner form used to have every question written into it as JSX, so what it
     * asked could only be changed by shipping code. It renders from these instead. Only
     * active ones are sent: a question switched off stops being asked without losing the
     * answers already given to it.
     */
    public List<FormField> formFields() {
        return formFields.findByActiveTrueOrderByPositionAsc();
    }

    /** Each section saves on its own so a half filled form is never lost. */
    public IntakeForm saveSection(String userId, String section, Map<String, Object> payload) {
        Learner l = require(userId);
        if (formSections.findByKey(section).isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unknown form section: " + section);
        }
        IntakeForm f = intake(userId);
        /*
         * Required means required on the server too.
         *
         * The form only checked this in the browser, so a PUT with an empty body marked
         * any section done and could clear the form gate with nothing filled in. Same
         * rule as the page: active, not read only, shown for this profile type, and
         * blank after trimming. A read only field is filled from the record, so it is
         * never the learner's to supply here.
         */
        payload = payload == null ? new LinkedHashMap<>() : new LinkedHashMap<>(payload);
        Object typeGiven = payload.get("profileType");
        String profileType = typeGiven != null && !String.valueOf(typeGiven).isBlank()
                ? String.valueOf(typeGiven) : f.getProfileType();

        /*
         * Contact details come from the learner's record, not from the form.
         *
         * Email and contact number are whatever the record says, whatever was sent. The
         * WhatsApp number is the record's when it has one; when it does not, the learner
         * gives it here, it is checked like any mobile number, and it is written to the
         * record so mentors and reminders reach them on it.
         */
        User me = users.findById(userId).orElseThrow();
        String recordWhatsapp = null;
        for (FormField field : formFields.findBySectionKeyOrderByPositionAsc(section)) {
            switch (field.getKey()) {
                case "email" -> payload.put("email", me.getEmail());
                case "phone" -> payload.put("phone", me.getPhone() == null ? "" : me.getPhone());
                case "whatsapp" -> {
                    if (me.getWhatsapp() != null && !me.getWhatsapp().isBlank()) {
                        payload.put("whatsapp", me.getWhatsapp());
                    } else {
                        recordWhatsapp = Validate.phone(stringOf(payload.get("whatsapp")), "WhatsApp number");
                        payload.put("whatsapp", recordWhatsapp == null ? "" : recordWhatsapp);
                    }
                }
                default -> { }
            }
        }

        List<String> missing = new ArrayList<>();
        boolean anythingAsked = false;
        boolean anythingGiven = false;
        for (FormField field : formFields.findBySectionKeyOrderByPositionAsc(section)) {
            if (!field.isActive()) continue;
            List<String> when = field.getShowWhen();
            if (when != null && !when.isEmpty() && (profileType == null || !when.contains(profileType))) continue;
            boolean fromRecord = field.isReadOnly() || RECORD_KEYS.contains(field.getKey());
            Object answer = payload.get(field.getKey());
            if (!fromRecord) {
                anythingAsked = true;
                if (!blankAnswer(answer) && !"no".equals(String.valueOf(answer))) anythingGiven = true;
            }
            checkAnswer(field, answer);
            if (field.isRequired() && !field.isReadOnly() && blankAnswer(answer)) missing.add(field.getLabel());
        }
        /* the skills grid is not a configured question; any rating counts as an answer */
        for (Map.Entry<String, Object> e : payload.entrySet()) {
            if (e.getKey().startsWith("skill_")) {
                anythingAsked = true;
                if (!blankAnswer(e.getValue())) anythingGiven = true;
            }
        }
        /*
         * A section with nothing in it is not saved.
         *
         * No question was required, so pressing Save on an untouched section marked it
         * done and, once every section had been pressed, cleared the onboarding gate with
         * an empty form. A section that asks the learner anything now needs at least one
         * answer, as well as every answer marked required.
         */
        if (anythingAsked && !anythingGiven) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Nothing was entered in this section. Fill it in before saving.");
        }
        if (!missing.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Still needed: " + String.join(", ", missing.subList(0, Math.min(3, missing.size()))));
        }
        if (recordWhatsapp != null) {
            me.setWhatsapp(recordWhatsapp);
            users.save(me);
        }
        f.getSections().put(section, payload);
        f.getCompletedSections().add(section);
        if ("professional".equals(section)) {
            Object type = payload.get("profileType");
            if (type != null) f.setProfileType(String.valueOf(type));
        }
        f.setUpdatedAt(Instant.now());
        /* only the required ones gate the form, so adding an optional section later
           never un-finishes somebody who already got through */
        Set<String> needed = formSections.findByActiveTrueOrderByPositionAsc().stream()
                .filter(FormSection::isRequired)
                .map(FormSection::getKey)
                .collect(Collectors.toSet());
        if (f.getCompletedSections().containsAll(needed)) {
            if (f.getSubmittedAt() == null) f.setSubmittedAt(Instant.now());
            l.setGateFormDone(true);
            learners.save(l);
        }
        return intakeForms.save(f);
    }

    /**
     * Whether an answer counts as not given. Mirrors the form's String(value).trim()
     * check, so the server never refuses what the page let through: a list is empty when
     * it has nothing in it, and anything else when it prints as blank.
     */
    /** Questions answered from the learner's record rather than by the learner. */
    private static final Set<String> RECORD_KEYS = Set.of("email", "phone", "whatsapp");

    /** The first and last year a YEAR question offers; the form draws the same range. */
    public static final int YEAR_FIRST = 1990;
    public static int yearLast() { return LocalDate.now().getYear() + 4; }

    private static String stringOf(Object v) {
        return v == null ? null : String.valueOf(v);
    }

    /**
     * An answer has to be the kind of thing its question asks for.
     *
     * The dropdowns only offer valid values, but a check that lives in the browser is a
     * hint: a stale page or a direct request could still store "Hindi" after the language
     * list became English and Tamil, or a phone number with letters in it.
     */
    private static void checkAnswer(FormField field, Object answer) {
        if (blankAnswer(answer)) return;
        String value = String.valueOf(answer).trim();
        String label = field.getLabel();
        switch (field.getType() == null ? "TEXT" : field.getType()) {
            case "PHONE" -> Validate.phone(value, label);
            case "EMAIL" -> Validate.email(value, label);
            case "CHOICE" -> {
                List<String> options = field.getOptions();
                if (options != null && !options.isEmpty() && !options.contains(value)) {
                    throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                            label + ": choose one of the options listed.");
                }
            }
            case "MULTI_CHOICE" -> {
                List<String> options = field.getOptions();
                if (options != null && !options.isEmpty()) {
                    for (String part : value.split("\\|")) {
                        if (!part.isBlank() && !options.contains(part)) {
                            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                                    label + ": choose from the options listed.");
                        }
                    }
                }
            }
            case "YEAR" -> {
                int year;
                try {
                    year = Integer.parseInt(value);
                } catch (NumberFormatException e) {
                    year = -1;
                }
                if (year < YEAR_FIRST || year > yearLast()) {
                    throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                            label + ": choose a year between " + YEAR_FIRST + " and " + yearLast() + ".");
                }
            }
            default -> { }
        }
    }

    private static boolean blankAnswer(Object v) {
        if (v == null) return true;
        if (v instanceof Collection<?> c) {
            return c.stream().allMatch(x -> x == null || String.valueOf(x).isBlank());
        }
        return String.valueOf(v).isBlank();
    }

    /* ---------------------------------------------------------------- chapter flow */

    /**
     * The chapter a learner opens: the topics to work through, then the test, the teach
     * back and the assignment.
     *
     * The video is not here. A chapter groups several of them and each one is fetched by
     * its own call, which is also what keeps the grant flow honest: one play, one
     * entitlement check, one logged id.
     */
    /**
     * May this learner open this chapter's material?
     *
     * One answer to the question, so the file guard and the chapter page cannot come to
     * different conclusions. Onboarding must be cleared and the chapter must sit in a
     * module their course actually contains: a learner is entitled to the library they
     * paid for and not to the rest of it.
     */
    public boolean canOpenChapter(String userId, String chapterId) {
        Learner l = learners.findByUserId(userId).orElse(null);
        if (l == null || chapterId == null) return false;
        Chapter c = chapters.findById(chapterId).orElse(null);
        if (c == null || c.getModuleId() == null) return false;
        /*
         * Hiding a draft from the roadmap is presentation. This is the rule: an
         * unpublished chapter, or one inside an unpublished module, is not openable even
         * by a learner who kept the link from before it was pulled back.
         */
        if (!c.isPublished()) return false;
        CourseModule mod = moduleRepo.findById(c.getModuleId()).orElse(null);
        if (mod == null || !mod.isPublished()) return false;
        /* onboarding, unless this module is one that opens before it */
        if (onboardingBlocks(l, mod)) return false;
        Bundle b = publishedCourseFor(l);
        return b != null && b.getModuleIds() != null && b.getModuleIds().contains(c.getModuleId());
    }

    /**
     * The same refusal chapter() gives, for every write against a chapter.
     *
     * Opening a chapter was checked; submitting its test, its teach back, its task and
     * asking its doubt block were not, so all four could be called for a chapter outside
     * the learner's course, unpublished, or before onboarding was done.
     */
    private void requireOpenable(Learner l, String userId, String chapterId) {
        Chapter c = chapterId == null ? null : chapters.findById(chapterId).orElse(null);
        if (c != null) requireOnboardingFor(l, c);
        if (!canOpenChapter(userId, chapterId)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Chapter not found.");
        }
    }

    /**
     * A chapter in a module that opens before onboarding (prerequisites): videos and
     * attachments only, every one open at once, watched in any order.
     */
    private boolean freeOrder(Chapter c) {
        return GatePolicy.anyOrder() || prereqChapter(c);
    }

    /** A chapter of a prerequisites module (one that opens before onboarding). */
    private boolean prereqChapter(Chapter c) {
        return c.getModuleId() != null && moduleRepo.findById(c.getModuleId())
                .map(CourseModule::isOpenBeforeOnboarding).orElse(false);
    }

    /** Every active topic before this one has to be done first, as topic() enforces. */
    private void requireEarlierTopicsWatched(Chapter c, Progress p, String topicId) {
        if (freeOrder(c)) return;
        for (Topic sibling : topics.findByChapterIdOrderByPositionAsc(c.getId())) {
            if (sibling.getId().equals(topicId)) break;
            if (sibling.isActive() && !p.getWatchedTopicIds().contains(sibling.getId())) {
                throw new ResponseStatusException(HttpStatus.FORBIDDEN,
                        "Finish " + sibling.getTitle() + " first.");
            }
        }
    }

    public Map<String, Object> chapter(String userId, String chapterId) {
        Learner l = require(userId);
        Chapter c = chapters.findById(chapterId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Chapter not found."));
        requireOnboardingFor(l, c);
        if (!canOpenChapter(userId, chapterId)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Chapter not found.");
        }
        Progress p = progressFor(l, c);
        List<Topic> ts = topics.findByChapterIdOrderByPositionAsc(chapterId).stream()
                .filter(Topic::isActive).toList();
        boolean videoOnly = prereqChapter(c);
        boolean markRule = freeOrder(c);
        boolean testOn = !videoOnly && c.getTest().isEnabled();
        boolean teachOn = !videoOnly && c.getTeachback().isEnabled();
        boolean taskOn = !videoOnly && c.getAssignment().isEnabled();

        /* a LinkedHashMap, not Map.of: that caps at ten pairs, and this payload was
           sitting exactly on the limit, so the next field added would not compile */
        Map<String, Object> m = new LinkedHashMap<>();

        Map<String, Object> chapterView = new LinkedHashMap<>();
        chapterView.put("id", c.getId());
        chapterView.put("title", c.getTitle());
        chapterView.put("summary", c.getSummary() == null ? "" : c.getSummary());
        chapterView.put("position", c.getPosition());
        chapterView.put("moduleId", c.getModuleId());
        chapterView.put("moduleName", moduleRepo.findById(c.getModuleId())
                .map(CourseModule::getName).orElse(""));
        chapterView.put("durationMin", ts.stream().mapToInt(Topic::getDurationMin).sum());
        chapterView.put("hasQuiz", testOn);
        chapterView.put("hasConceptCheck", teachOn);
        chapterView.put("hasTask", taskOn);
        chapterView.put("videoOnly", videoOnly);
        /* complete on every video watched plus "Mark as completed" */
        chapterView.put("markRule", markRule);
        chapterView.put("markedCompleteAt", p.getMarkedCompleteAt());
        /* the next chapter of the same module, so a prerequisites video can roll on into
           the next one when it ends */
        List<Chapter> siblings = chapters.findByModuleIdOrderByPositionAsc(c.getModuleId());
        String nextChapterId = null;
        boolean passed = false;
        for (Chapter x : siblings) {
            if (passed && x.isPublished()) { nextChapterId = x.getId(); break; }
            if (x.getId().equals(c.getId())) passed = true;
        }
        chapterView.put("nextChapterId", nextChapterId);
        chapterView.put("passMark", c.getTest().getPassMark());
        chapterView.put("attemptsAllowed", c.getTest().getAttempts());
        /*
         * How many are left, so the learner is told before they sit it rather than after.
         * A limit nobody can see is a trap, not a rule.
         */
        int used = quizAttempts.findByLearnerIdAndChapterId(l.getId(), chapterId).size();
        boolean testPassed = p.getQuizScore() != null
                && p.getQuizScore() >= c.getTest().getPassMark();
        chapterView.put("testPassed", testPassed);
        chapterView.put("attemptsLeft", testPassed ? 0
                : Math.max(0, c.getTest().getAttempts() - used));
        chapterView.put("teachbackPrompt", c.getTeachback().getPrompt() == null
                ? "" : c.getTeachback().getPrompt());
        m.put("chapter", chapterView);

        Map<String, Object> asg = new LinkedHashMap<>();
        asg.put("enabled", taskOn);
        asg.put("title", c.getAssignment().getTitle());
        asg.put("brief", c.getAssignment().getBrief() == null ? "" : c.getAssignment().getBrief());
        asg.put("dueDays", c.getAssignment().getDueDays());
        asg.put("marks", c.getAssignment().getMarks());
        asg.put("allow", c.getAssignment().getAllow());
        asg.put("resubmit", c.getAssignment().isResubmit());
        asg.put("lockNext", c.getAssignment().isLockNext());
        asg.put("fileIds", c.getAssignment().getFileIds());
        /* resolved, so a button can say "rubric.pdf, 240 KB" rather than "Download" */
        asg.put("files", fileService.viewsOf(c.getAssignment().getFileIds()));
        /* the real date, not a number of days the learner has to add up themselves */
        Assignment openRow = taskOn ? openAssignment(l, c) : null;
        asg.put("dueAt", openRow == null ? null : openRow.getDueAt());
        m.put("assignmentBrief", asg);

        /* the list to work through, each one locked behind the one before it */
        List<Map<String, Object>> topicViews = new ArrayList<>();
        boolean prevDone = true;
        for (Topic t : ts) {
            boolean seen = p.getWatchedTopicIds().contains(t.getId());
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("id", t.getId());
            item.put("title", t.getTitle());
            item.put("summary", t.getSummary() == null ? "" : t.getSummary());
            item.put("position", t.getPosition());
            item.put("durationMin", t.getDurationMin());
            item.put("codeRunner", t.getCodeRunner());
            item.put("watched", seen);
            item.put("resources", resourceService.countFor(t.getId()));
            item.put("locked", !markRule && !prevDone);
            topicViews.add(item);
            prevDone = seen;
        }
        m.put("topics", topicViews);
        m.put("topicsWatched", topicViews.stream().filter(t -> (Boolean) t.get("watched")).count());

        m.put("progress", p);
        m.put("questions", testOn ? quizQuestions.findByChapterId(chapterId).stream()
                .filter(q -> !q.isDraft())          // drafts are never served to a learner
                .map(q -> Map.of("id", q.getId(), "prompt", q.getPrompt(), "options", q.getOptions()))
                .toList() : List.of());
        m.put("attempts", quizAttempts.findByLearnerIdAndChapterId(l.getId(), chapterId));
        m.put("assignment", taskOn ? openAssignment(l, c) : null);
        return m;
    }

    /**
     * The task exists from the moment the chapter opens, not from the moment it is
     * handed in.
     *
     * It used to be created by the submit call, which meant a configured assignment was
     * invisible until a learner had already done it: nothing on their Projects and tasks
     * page, nothing in any pending count, and no due date for the at-risk sweep to read.
     * Opening the chapter is what sets the clock running, so this is where the row is
     * written, once, at ASSIGNED.
     */
    private Assignment openAssignment(Learner l, Chapter c) {
        return assignments
                .findFirstByLearnerIdAndChapterIdOrderBySubmittedAtDesc(l.getId(), c.getId())
                .orElseGet(() -> {
                    Chapter.AssignmentSpec spec = c.getAssignment();
                    Assignment a = new Assignment();
                    a.setLearnerId(l.getId());
                    a.setChapterId(c.getId());
                    a.setTitle(spec.getTitle() == null || spec.getTitle().isBlank()
                            ? c.getTitle() + " assignment" : spec.getTitle());
                    a.setBrief(spec.getBrief());
                    a.setOrigin("CHAPTER");
                    a.setStatus("ASSIGNED");
                    /* carried onto the row, so the mentor marks against the rubric the
                       chapter named rather than against nothing */
                    a.setRubricId(spec.getRubricId());
                    a.setMaxMarks(spec.getMarks());
                    a.setSubmittedAt(null);
                    a.setDueAt(Instant.now().plus(Math.max(1, spec.getDueDays()), ChronoUnit.DAYS));
                    return assignments.save(a);
                });
    }

    /**
     * One topic: the video reference and everything attached to it.
     *
     * Ordering is enforced here and not only in the roadmap, because a locked topic that
     * is merely greyed out in the UI is not locked.
     */
    public Map<String, Object> topic(String userId, String topicId) {
        Learner l = require(userId);
        Topic t = topics.findById(topicId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Topic not found."));
        Chapter c = chapters.findById(t.getChapterId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Chapter not found."));
        requireOnboardingFor(l, c);
        Progress p = progressFor(l, c);
        requireEarlierTopicsWatched(c, p, topicId);

        Map<String, Object> view = new LinkedHashMap<>();
        view.put("id", t.getId());
        view.put("title", t.getTitle());
        view.put("summary", t.getSummary() == null ? "" : t.getSummary());
        view.put("position", t.getPosition());
        view.put("durationMin", t.getDurationMin());
        view.put("codeRunner", t.getCodeRunner());
        // the reference, never a provider id or a URL
        view.put("videoRef", t.getVideoRef() == null ? "" : t.getVideoRef());
        view.put("watched", p.getWatchedTopicIds().contains(t.getId()));

        Map<String, Object> m = new LinkedHashMap<>();
        m.put("topic", view);
        m.put("chapterId", c.getId());
        m.put("chapterTitle", c.getTitle());
        /* everything the teacher attached: video, notes, notebooks, datasets, links */
        m.put("resources", resourceService.viewFor(t.getId(), l.getTrackType().name(), true));
        /* a recap or doubt session about this topic belongs here, where it is needed,
           not only in the library where it has to be hunted for */
        m.put("sessionRecordings", recordingService.forChapter(c.getId(), l));
        m.put("progress", p);
        return m;
    }

    private Progress progressFor(Learner l, Chapter c) {
        return progress.findByLearnerIdAndChapterId(l.getId(), c.getId()).orElseGet(() -> {
            Progress p = new Progress();
            p.setLearnerId(l.getId());
            p.setChapterId(c.getId());
            p.setModuleId(c.getModuleId());
            return progress.save(p);
        });
    }

    /**
     * Watching is recorded against the topic. The chapter's own watched flag is set only
     * when every topic in it is done, so nothing downstream has to count topics to find
     * out whether a chapter has been sat through.
     */
    public Progress markWatched(String userId, String topicId) {
        Learner l = require(userId);
        Topic t = topics.findById(topicId).orElseThrow(() ->
                new ResponseStatusException(HttpStatus.NOT_FOUND, "Topic not found."));
        Chapter c = chapters.findById(t.getChapterId()).orElseThrow(() ->
                new ResponseStatusException(HttpStatus.NOT_FOUND, "Chapter not found."));
        /*
         * Watched has to mean watched.
         *
         * This took the client's word for it: one POST per topic id marked it done, with
         * no check that the chapter was the learner's, that the topics before it were
         * finished, or that a second of the video had played. The chapter rules apply,
         * the order topic() enforces applies, and the stored watch position has to show
         * at least ninety percent of one of the topic's videos.
         */
        requireOpenable(l, userId, c.getId());
        if (!t.isActive()) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Topic not found.");
        }
        Progress p = progressFor(l, c);
        if (p.getWatchedTopicIds().contains(topicId)) return p;   // already done, nothing to check
        requireEarlierTopicsWatched(c, p, topicId);

        Set<String> refs = new LinkedHashSet<>();
        if (t.getVideoRef() != null && !t.getVideoRef().isBlank()) refs.add(t.getVideoRef());
        for (Map<String, Object> r : resourceService.viewFor(t.getId(), l.getTrackType().name(), true)) {
            Object ref = r.get("videoRef");
            if ("VIDEO".equals(r.get("kind")) && ref != null && !String.valueOf(ref).isBlank()) {
                refs.add(String.valueOf(ref));
            }
        }
        /* a topic with nothing to play has nothing to prove; it is notes or links only */
        if (!refs.isEmpty()) {
            int best = watch.bestPercent(l.getId(), refs);
            if (best < 0) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                        "No playback has been recorded for this topic yet. Play the video to mark it watched.");
            }
            if (best < 90) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                        "This topic's video is " + best + "% watched. It counts once you reach 90%.");
            }
        }
        p.getWatchedTopicIds().add(topicId);

        List<Topic> ts = topics.findByChapterIdOrderByPositionAsc(c.getId()).stream()
                .filter(Topic::isActive).toList();
        p.setWatched(!ts.isEmpty() && ts.stream()
                .allMatch(x -> p.getWatchedTopicIds().contains(x.getId())));
        p.setUpdatedAt(Instant.now());
        Progress saved = progress.save(p);
        /* a topic more watched moves the percentage and the rank */
        snapshots.refresh(l);
        return saved;
    }

    /**
     * The chapter test, and the rules that were sitting on the chapter doing nothing.
     *
     * Pass mark and attempt limit were both editable per chapter and neither was read.
     * A learner could sit the test any number of times, and a score of zero completed the
     * chapter and opened the next one, because completion only asked whether a score
     * existed. The test was decorative.
     *
     * The best attempt is what counts, not the first. Keeping the first was the harsher
     * half of two policies at once: the score was frozen on a bad day and nothing stopped
     * the learner moving on anyway. If a retake is allowed at all then it has to be able
     * to change the outcome, otherwise it is busywork.
     */
    public Map<String, Object> submitQuiz(String userId, String chapterId, Map<String, Integer> answers) {
        Learner l = require(userId);
        Chapter c = chapters.findById(chapterId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Chapter not found."));
        requireOpenable(l, userId, chapterId);
        List<QuizQuestion> qs = quizQuestions.findByChapterId(chapterId).stream()
                .filter(q -> !q.isDraft()).toList();
        if (qs.isEmpty()) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "This chapter has no test.");

        List<QuizAttempt> already = quizAttempts.findByLearnerIdAndChapterId(l.getId(), chapterId);
        int limit = Math.max(1, c.getTest().getAttempts());
        int passMark = c.getTest().getPassMark();
        boolean alreadyPassed = already.stream()
                .anyMatch(a -> a.getScore() >= passMark);
        if (!alreadyPassed && already.size() >= limit) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "You have used all " + limit + " attempts on this test. Ask your mentor to reopen it.");
        }
        if (alreadyPassed) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "You have already passed this test.");
        }

        /*
         * Scored on marks rather than on a count of questions. A test where nobody has
         * set a weight has every question on the default of one, so this is arithmetically
         * the old behaviour and no existing chapter's pass mark shifts under it.
         */
        int earned = 0;
        int available = 0;
        List<Map<String, Object>> review = new ArrayList<>();
        for (QuizQuestion q : qs) {
            Integer given = answers.get(q.getId());
            boolean ok = given != null && given == q.getCorrectIndex();
            available += q.getMarks();
            if (ok) earned += q.getMarks();
            review.add(Map.of("id", q.getId(), "correctIndex", q.getCorrectIndex(),
                    "given", given == null ? -1 : given, "correct", ok,
                    "marks", q.getMarks(),
                    "explanation", q.getExplanation() == null ? "" : q.getExplanation()));
        }
        double score = available == 0 ? 0 : Math.round(earned * 100.0 / available);

        int attemptNo = already.size() + 1;
        QuizAttempt a = new QuizAttempt();
        a.setLearnerId(l.getId());
        a.setChapterId(chapterId);
        a.setAttemptNo(attemptNo);
        a.setScore(score);
        a.setAnswers(answers);
        quizAttempts.save(a);

        Progress p = progressFor(l, c);
        if (p.getQuizScore() == null || score > p.getQuizScore()) p.setQuizScore(score);
        p.setUpdatedAt(Instant.now());
        progress.save(p);
        snapshots.refresh(l);   // the test average

        boolean passed = score >= passMark;
        int left = passed ? 0 : Math.max(0, limit - attemptNo);
        return Map.of("score", score, "attemptNo", attemptNo,
                "recordedScore", p.getQuizScore(), "review", review,
                "passMark", passMark, "passed", passed, "attemptsLeft", left,
                "note", passed ? "Passed. This chapter's test is done."
                        : left > 0
                            ? "Below " + passMark + ". " + left + " attempt" + (left > 1 ? "s" : "") + " left."
                            : "Below " + passMark + " and no attempts left. Your mentor can reopen it.");
    }

    /**
     * A mentor reopening a test.
     *
     * Attempts have to be exhaustible for the limit to mean anything, and a learner who
     * has run out has to have somewhere to go that is not a support ticket. Clearing the
     * attempts is deliberate rather than raising the cap: the record of what they scored
     * stays in the mentor's view, and the next attempt starts the count again.
     */
    public Map<String, Object> reopenTest(String learnerId, String chapterId) {
        List<QuizAttempt> rows = quizAttempts.findByLearnerIdAndChapterId(learnerId, chapterId);
        if (rows.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "There is nothing to reopen.");
        }
        quizAttempts.deleteAll(rows);
        progress.findByLearnerIdAndChapterId(learnerId, chapterId).ifPresent(p -> {
            p.setQuizScore(null);
            p.setUpdatedAt(Instant.now());
            progress.save(p);
            /* the cleared score no longer counts towards their test average */
            snapshots.refresh(learnerId);
        });
        return Map.of("cleared", rows.size());
    }

    /**
     * "Mark as completed" on a chapter.
     *
     * Every chapter in any-order mode (the default) and every prerequisites chapter; with
     * the step by step order on, other chapters complete on their test, teach back and
     * task instead. Every
     * video has to be watched first, which markWatched has already checked against the
     * recorded playback, so the button cannot stand in for watching.
     */
    public Map<String, Object> markChapterComplete(String userId, String chapterId) {
        Learner l = require(userId);
        Chapter c = chapters.findById(chapterId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Chapter not found."));
        requireOpenable(l, userId, chapterId);
        if (!freeOrder(c)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "This chapter completes through its test, teach back and assignment, not by marking it.");
        }
        Progress p = progressFor(l, c);
        List<Topic> ts = topics.findByChapterIdOrderByPositionAsc(chapterId).stream()
                .filter(Topic::isActive).toList();
        for (Topic t : ts) {
            if (!p.getWatchedTopicIds().contains(t.getId())) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                        "Watch " + t.getTitle() + " first, then mark the chapter as completed.");
            }
        }
        if (p.getMarkedCompleteAt() == null) {
            p.setMarkedCompleteAt(Instant.now());
            p.setUpdatedAt(Instant.now());
            progress.save(p);
            snapshots.refresh(l);
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("markedCompleteAt", p.getMarkedCompleteAt());
        return out;
    }

    /**
     * Teach back. The model reads the explanation against the chapter and returns a
     * score with one thing to fix. If the model is unreachable the length rule takes
     * over, because a learner should never be stuck mid chapter waiting on a server.
     */
    public Map<String, Object> conceptCheck(String userId, String chapterId, String explanation) {
        Learner l = require(userId);
        featureService.require(l, "ai_teach_back", "Teach back is not part of your programme.");
        Chapter c = chapters.findById(chapterId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Chapter not found."));
        requireOpenable(l, userId, chapterId);
        String text = explanation == null ? "" : explanation.trim();

        Double score = null;
        String verdict = null;
        boolean modelUsed = false;

        var judged = ai.completeJson(
                "You grade a learner explaining a concept back in their own words. "
                + "Be fair and specific. Score 0 to 100 on whether they show understanding, "
                + "not on wording or length.",
                "Chapter: " + c.getTitle()
                    + "\nModule: " + moduleRepo.findById(c.getModuleId()).map(CourseModule::getName).orElse("")
                    + "\nLearner explanation: " + text
                    + "\nReturn {\"score\": number, \"verdict\": string, \"fix\": string} "
                    + "where verdict is one short sentence and fix is the single most useful "
                    + "thing they should add.",
                "TEACH_BACK", l.getId(), chapterId);

        if (judged.isPresent() && judged.get().has("score")) {
            score = Math.max(0, Math.min(100, judged.get().get("score").asDouble()));
            verdict = judged.get().path("verdict").asText("");
            String fix = judged.get().path("fix").asText("");
            if (!fix.isBlank()) verdict = verdict + " " + fix;
            modelUsed = true;
        }

        Progress p = progressFor(l, c);
        if (modelUsed) {
            /* the best graded attempt stands, the same rule as the test: a retake that
               scores lower is fed back but does not take a mark away */
            if (p.getConceptCheckScore() == null || score > p.getConceptCheckScore()) {
                p.setConceptCheckScore(score);
            }
            p.setConceptCheckPending(false);
        } else {
            /*
             * The model is unreachable, so nothing is graded.
             *
             * This used to fall back to a word count: eighty words of anything scored a
             * hundred, and the only trace was a "rubric" string in the response that no
             * screen displayed. A restart or a busy GPU quietly turned the teach back
             * into a length check, and the mentor could not tell an AI-graded 85 from a
             * counted one.
             *
             * The answer is kept and the chapter still opens on it, because a learner
             * should never be stuck mid chapter waiting on a server. It is simply held
             * ungraded until the model can read it, which is honest about what happened.
             *
             * A score already graded is left alone. Nulling it here meant one retry while
             * the model was down wiped a real mark and the chapter's teach back fell back
             * to pending; the new answer waits beside it instead.
             */
            p.setConceptCheckPending(true);
            verdict = "Saved. The assistant could not be reached, so this is waiting to be "
                    + "read rather than scored. Your mentor can see it in the meantime.";
        }
        p.setConceptCheckAnswer(text);
        p.setUpdatedAt(Instant.now());
        progress.save(p);
        /* no snapshot number is the teach back's, but it is activity, and lastActiveAt is */
        snapshots.refresh(l);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("score", score);
        out.put("verdict", verdict);
        out.put("pending", !modelUsed);
        out.put("gradedBy", modelUsed ? ai.modelName() : null);
        return out;
    }

    /**
     * Doubt block. Grounded in this chapter alone and told to refuse anything else,
     * so it stays a study aid rather than a general chatbot, and every exchange is
     * kept so mentors can see where the cohort is actually stuck.
     */
    public Map<String, Object> askDoubt(String userId, String chapterId, String question) {
        Learner l = require(userId);
        Chapter c = chapters.findById(chapterId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Chapter not found."));
        requireOpenable(l, userId, chapterId);
        String module = moduleRepo.findById(c.getModuleId()).map(CourseModule::getName).orElse("");
        var answer = ai.complete(
                "You help a learner with one chapter of a course. Answer only what relates to "
                + "this chapter. If the question is outside it, say so in one line and suggest "
                + "they raise it in the doubt clearing session. Never invent course policy. "
                + "Keep it under 120 words.",
                "Chapter: " + c.getTitle() + "\nModule: " + module
                    + "\nTopics in it: " + topics.findByChapterIdOrderByPositionAsc(chapterId)
                        .stream().map(Topic::getTitle).collect(Collectors.joining(", "))
                    + "\nBrief: " + (c.getAssignment().getBrief() == null
                        ? "" : c.getAssignment().getBrief())
                    + "\nQuestion: " + question,
                "DOUBT", l.getId(), chapterId);

        return answer
                .map(a -> Map.<String, Object>of("answer", a, "model", ai.modelName(), "available", true))
                .orElse(Map.of("answer",
                        "The assistant is not reachable right now. Post this in your doubt clearing "
                        + "session or the group and a mentor will pick it up.",
                        "model", "", "available", false));
    }

    /**
     * Handing in a chapter task.
     *
     * This used to write a brand new Assignment on every submission and drop the
     * uploaded file on the floor, because the controller sent a fileId that this
     * signature had no parameter for. Both are gone: the row is the one the chapter
     * opened, and the submission is a turn on its thread like every other, so a
     * resubmission never overwrites what came before it.
     */
    public Assignment submitTask(String userId, String chapterId, String url,
                                 List<String> fileIds, String notes) {
        Learner l = require(userId);
        Chapter c = chapters.findById(chapterId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Chapter not found."));
        requireOpenable(l, userId, chapterId);
        if (!c.getAssignment().isEnabled()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "This chapter has no assignment.");
        }
        if ((url == null || url.isBlank()) && (fileIds == null || fileIds.isEmpty())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Attach a file or paste a link.");
        }
        /*
         * The allowed types, enforced rather than displayed.
         *
         * "accepts pdf, ipynb, py, zip" was shown to the learner and checked by nothing,
         * so a mentor opening a .docx where a notebook was asked for was a wasted round
         * trip for both people. Blank still means anything the global file filter takes.
         */
        String allow = c.getAssignment().getAllow();
        if (allow != null && !allow.isBlank() && fileIds != null) {
            Set<String> ok = Arrays.stream(allow.split("[,\\s]+"))
                    .map(x -> x.trim().toLowerCase().replace(".", ""))
                    .filter(x -> !x.isEmpty()).collect(Collectors.toSet());
            for (Map<String, Object> fv : fileService.viewsOf(fileIds)) {
                String ext = String.valueOf(fv.get("ext"));
                if (!ext.isEmpty() && !ok.contains(ext)) {
                    throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                            fv.get("filename") + " is a ." + ext + " file. This assignment takes "
                                    + allow + ".");
                }
            }
        }
        Assignment a = openAssignment(l, c);
        if ("APPROVED".equals(a.getStatus()) && !c.getAssignment().isResubmit()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "This one is approved and does not take another submission.");
        }
        String name = users.findById(l.getUserId()).map(User::getFullName).orElse("Learner");
        return tasks.submit(a.getId(), l.getId(), name, url, fileIds, notes);
    }

    /* ---------------------------------------------------------------- sessions */

    public List<Map<String, Object>> openSlots(String userId, String kind) {
        Learner l = require(userId);
        boolean premium = l.getTrackType() == Learner.TrackType.PREMIUM;
        String scope = premium ? "PREMIUM" : "BATCH";
        /*
         * Future, open, published slots in their track, over the startsAt index. The open
         * flag alone used to pull every open slot ever created, past ones included, and
         * each row then looked up its mentor, its seat count and the learner's booking on
         * its own. Those are now one read each for the whole list.
         */
        /*
         * "Future" was startsAt after now, which dropped a session the moment it started.
         * The join window stays open through the session and a little after, so a learner
         * who was two minutes late, or who reloaded the page, found the row gone and no
         * way back in. The read now reaches back far enough to cover any session still
         * inside its window, and the window itself decides below.
         */
        Instant now = Instant.now();
        List<Slot> upcoming = mongo.find(Query.query(Criteria.where("startsAt").gt(now.minus(6, ChronoUnit.HOURS))
                        .and("trackScope").in(List.of(scope, "BOTH"))
                        .and("open").is(true).and("published").ne(false))
                .with(Sort.by(Sort.Direction.ASC, "startsAt")), Slot.class).stream()
                .filter(s -> s.getStartsAt().isAfter(now)
                        || ((Instant) meetings.windowFor(s).get("closesAt")).isAfter(now))
                .collect(Collectors.toList());
        Map<String, String> mentorNames = new HashMap<>();
        users.findAllById(upcoming.stream().map(Slot::getMentorId).filter(Objects::nonNull)
                .collect(Collectors.toSet())).forEach(u -> mentorNames.put(u.getId(), u.getFullName()));
        Map<String, Long> taken = new HashMap<>();
        if (!upcoming.isEmpty()) {
            for (org.bson.Document d : mongo.aggregate(Aggregation.newAggregation(
                            Aggregation.match(Criteria.where("slotId").in(upcoming.stream().map(Slot::getId).toList())),
                            Aggregation.group("slotId").count().as("n")),
                    Booking.class, org.bson.Document.class).getMappedResults()) {
                Object n = d.get("n");
                taken.put(String.valueOf(d.get("_id")), n instanceof Number x ? x.longValue() : 0L);
            }
        }
        Set<String> mine = bookings.findByLearnerId(l.getId()).stream()
                .map(Booking::getSlotId).filter(Objects::nonNull).collect(Collectors.toSet());
        return upcoming.stream()
                .filter(s -> kind == null || kind.equalsIgnoreCase(s.getKind()))
                /*
                 * Doubt clearing is combined across batches: anyone from any batch can
                 * join, which is why recordings are not batch specific either. The old
                 * rule dropped every slot carrying a batch id, so a schedule created
                 * against a batch silently hid it from everybody else. A slot is now
                 * only private to a batch when it says so.
                 */
                .filter(s -> s.getBatchId() == null || s.isOpenToAllBatches()
                        || s.getBatchId().equals(l.getBatchId()))
                /* the five session-kind toggles, finally doing something */
                .filter(s -> featureService.sessionKindAllowed(l, s.getKind()))
                .filter(Slot::isPublished)
                .sorted(Comparator.comparing(Slot::getStartsAt))
                .map(s -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("id", s.getId());
                    m.put("kind", s.getKind());
                    m.put("startsAt", s.getStartsAt());
                    m.put("durationMin", s.getDurationMin());
                    m.put("mentor", s.getMentorId() == null ? null : mentorNames.get(s.getMentorId()));
                    m.put("seatsLeft", s.getCapacity() - taken.getOrDefault(s.getId(), 0L));
                    // the window, not the link: the link is fetched on click
                    m.putAll(meetings.windowFor(s));
                    m.put("booked", mine.contains(s.getId()));
                    return m;
                })
                .collect(Collectors.toList());
    }

    /**
     * Premium books a one to one slot. Batch never books: doubt clearing is a fixed
     * group session, so the button is not offered on that side.
     */
    public Booking book(String userId, String slotId) {
        Learner l = require(userId);
        Slot s = slots.findById(slotId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Slot not found."));
        /*
         * Who may book a private slot is a per-track setting, not a hard-coded track
         * check. It was written as "batch cannot book", which is the default but not the
         * rule: the rule is the one_to_one_booking toggle, so a batch learner who has been
         * granted it individually gets it, and premium can have it withdrawn.
         */
        if (!featureService.sessionKindAllowed(l, s.getKind())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN,
                    "That kind of session is not part of your programme.");
        }
        if (!"GROUP_DOUBT".equals(s.getKind())) {
            featureService.require(l, "one_to_one_booking",
                    "Your track joins the fixed group sessions. There is no one to one booking.");
        }
        /*
         * A learner belongs to one mentor, and the one to one is that relationship.
         * Everything else on the board is open to any host, which is the point of the
         * rotation: the group sessions are the org's, the private session is the
         * mentor's.
         */
        if (("DOUBT".equals(s.getKind()) || "ONE_ON_ONE".equals(s.getKind()))
                && l.getMentorId() != null && s.getMentorId() != null
                && !l.getMentorId().equals(s.getMentorId())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN,
                    "One to one sessions are with your own mentor. Group sessions are open to any of them.");
        }
        if (bookings.countBySlotId(slotId) >= s.getCapacity()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "That slot is full. Pick another time.");
        }
        if (bookings.findBySlotIdAndLearnerId(slotId, l.getId()).isPresent()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "You have already booked this slot.");
        }
        Booking b = new Booking();
        b.setSlotId(slotId);
        b.setLearnerId(l.getId());
        bookings.save(b);
        /*
         * Booking is not attending.
         *
         * This used to clear the onboarding gate the moment the booking row was written,
         * so a learner who booked and never appeared had their modules opened for them.
         * The gate is now cleared by ScheduleService.mark when the mentor takes
         * attendance, which is the record of the session actually happening.
         */
        if (s.getCapacity() == 1) {
            s.setOpen(false);
            slots.save(s);
        }
        return b;
    }

    /* ---------------------------------------------------------------- mocks, projects */

    /**
     * Premium: a mock opens automatically when a module is finished.
     * Batch: the tile stays visible but locked until one project is approved, and the
     * learner then asks for it rather than getting it automatically.
     */
    public Map<String, Object> mockEligibility(String userId) {
        Learner l = require(userId);
        if (l.getTrackType() == Learner.TrackType.PREMIUM) {
            long completeTopics = roadmap(l).stream()
                    .filter(t -> Integer.valueOf(0).equals(t.get("total")) == false
                            && t.get("done").equals(t.get("total")))
                    .count();
            return Map.of("eligible", completeTopics > 0, "origin", "AUTO",
                    "reason", completeTopics > 0 ? "A module is complete."
                            : "Finish a module to open your mock interview.");
        }
        long approved = projects.countByLearnerIdAndStatus(l.getId(), "APPROVED");
        return Map.of("eligible", approved > 0, "origin", "REQUEST",
                "reason", approved > 0 ? "One project approved. You can request a mock."
                        : "Complete and get one project approved to unlock this.");
    }

    public MockRequest requestMock(String userId, String moduleId) {
        Learner l = require(userId);
        Map<String, Object> e = mockEligibility(userId);
        if (!Boolean.TRUE.equals(e.get("eligible"))) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, String.valueOf(e.get("reason")));
        }
        /*
         * One open request at a time. A double click, or a second tab, used to file a
         * duplicate that sat in the mentor's queue beside the first. Open is anything
         * that has not reached an end state (PENDING and SCHEDULED today).
         */
        Set<String> ended = Set.of("DONE", "COMPLETED", "DECLINED", "CANCELLED");
        boolean open = mocks.findByLearnerId(l.getId()).stream()
                .anyMatch(r -> r.getStatus() == null || !ended.contains(r.getStatus()));
        if (open) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "You already have a mock interview request open. It will be scheduled before another can be asked for.");
        }
        MockRequest m = new MockRequest();
        m.setLearnerId(l.getId());
        m.setModuleId(moduleId);
        m.setOrigin(String.valueOf(e.get("origin")));
        return mocks.save(m);
    }

    public ProjectWork submitProject(String userId, ProjectWork body) {
        Learner l = require(userId);
        body.setId(null);
        body.setLearnerId(l.getId());
        body.setStatus("SUBMITTED");
        body.setSubmittedAt(Instant.now());
        return projects.save(body);
    }

    public ResumeVersion addResume(String userId, String filename, String url, String fileId) {
        Learner l = require(userId);
        if ((url == null || url.isBlank()) && (fileId == null || fileId.isBlank())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Upload the file or give a link to it.");
        }
        List<ResumeVersion> existing = resumes.findByLearnerIdOrderByVersionDesc(l.getId());
        ResumeVersion r = new ResumeVersion();
        r.setLearnerId(l.getId());
        r.setVersion(existing.isEmpty() ? 1 : existing.get(0).getVersion() + 1);
        r.setFilename(filename);
        /* a link is still a link, and still has to be one */
        r.setUrl(Validate.link(url, "Resume link"));
        r.setFileId(fileId == null || fileId.isBlank() ? null : fileId);
        return resumes.save(r);
    }

    /* ---------------------------------------------------------------- batch surfaces */

    public Map<String, Object> batchView(Learner l) {
        /* a null id reaches Mongo as a query it refuses outright, which surfaces as a
           500 rather than an empty page */
        if (l.getBatchId() == null || l.getBatchId().isBlank()) return Map.of();
        Batch b = batches.findById(l.getBatchId()).orElse(null);
        if (b == null) return Map.of();
        List<Learner> roster = learners.findByBatchId(b.getId());
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("code", b.getCode());
        m.put("name", b.getName());
        m.put("startDate", b.getStartDate());
        m.put("inductionDate", b.getInductionDate());
        m.put("inductionDone", b.isInductionDone());
        // a ref, never a link: playback still goes through the grant flow
        m.put("inductionRecordingId", b.getInductionRecordingId());
        m.put("whatsappLink", b.getWhatsappLink());
        m.put("size", roster.size());
        /* the names in one read, not one per classmate */
        Map<String, String> names = new HashMap<>();
        users.findAllById(roster.stream().map(Learner::getUserId).filter(Objects::nonNull)
                .collect(Collectors.toSet())).forEach(u -> names.put(u.getId(), u.getFullName()));
        m.put("roster", roster.stream().map(x -> {
            String n = names.get(x.getUserId());
            return n == null ? "Learner" : n;
        }).sorted().toList());
        m.put("announcements", announcements.findByBatchIdOrderByCreatedAtDesc(b.getId()));
        /*
         * Both of these are toggles on the Track features screen, so they are answered
         * here rather than drawn unconditionally and hidden in the browser. Off means the
         * numbers never leave the server, which is what an admin switching them off is
         * asking for.
         */
        boolean pace = featureService.enabled(l, "cohort_pace");
        boolean board = featureService.enabled(l, "batch_leaderboard");
        m.put("cohortPace", pace ? cohortPace(l, roster) : null);
        m.put("leaderboard", board ? leaderboard(b.getId()) : List.of());
        m.put("rank", board ? rankFor(l, roster.size()) : null);
        return m;
    }

    /**
     * Cohort pace is the earliest at risk signal a learner gets about themselves.
     *
     * The roster is already loaded for the names, and each row carries its snapshot, so
     * the average is arithmetic over rows in hand rather than a recomputation per
     * learner. A row not yet worked out is computed once here and kept.
     */
    private Map<String, Object> cohortPace(Learner me, List<Learner> roster) {
        double mine = snapshots.ensure(me).getProgressPercent();
        double avg = roster.stream()
                .mapToDouble(x -> snapshots.ensure(x).getProgressPercent())
                .average().orElse(0);
        return Map.of("mine", Math.round(mine), "cohortAverage", Math.round(avg),
                "standing", mine >= avg ? "AHEAD" : "BEHIND");
    }

    /**
     * Where they stand, in their batch and across everyone on the same course. Both,
     * because a small batch makes a rank meaningless on its own.
     *
     * Counted, not computed. This used to work out the percentage of every learner in
     * the batch and, through findAll, of every learner on the course, on every view of
     * the batch page. The percentage is on each learner row now, so a place is one more
     * than the number of rows strictly ahead, which is a count over an index. Ties still
     * share a place, and the course pool still leaves out anyone on hold.
     */
    private Map<String, Object> rankFor(Learner l, int batchSize) {
        int mine = snapshots.ensure(l).getProgressPercent();
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("inBatch", batchSize == 0 ? 0
                : (int) learners.countByBatchIdAndProgressPercentGreaterThan(l.getBatchId(), mine) + 1);
        m.put("batchSize", batchSize);

        long courseSize = l.getBundleId() == null ? 0
                : learners.countByBundleIdAndOnHoldFalse(l.getBundleId());
        m.put("overall", courseSize == 0 ? 0
                : (int) learners.countByBundleIdAndOnHoldFalseAndProgressPercentGreaterThan(
                        l.getBundleId(), mine) + 1);
        m.put("overallSize", courseSize);
        return m;
    }

    /**
     * The batch's top ten, read off the batch index in order rather than by computing
     * everyone and sorting. A row the sweep has not reached yet is computed as it is
     * shown, and the ten re-sorted on the fresh numbers.
     */
    public List<Map<String, Object>> leaderboard(String batchId) {
        if (batchId == null || batchId.isBlank()) return List.of();
        List<Learner> top = learners.findTop10ByBatchIdOrderByProgressPercentDesc(batchId);
        Map<String, String> names = new HashMap<>();
        users.findAllById(top.stream().map(Learner::getUserId).filter(Objects::nonNull)
                .collect(Collectors.toSet())).forEach(u -> names.put(u.getId(), u.getFullName()));
        return top.stream().map(x -> {
            Map<String, Object> s = stats(x);
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("name", Optional.ofNullable(names.get(x.getUserId())).orElse("Learner"));
            row.put("percent", s.get("percent"));
            row.put("avgQuiz", s.get("avgQuiz"));
            row.put("tasksApproved", s.get("tasksApproved"));
            return row;
        }).sorted((a, b) -> Integer.compare(
                ((Number) b.get("percent")).intValue(), ((Number) a.get("percent")).intValue()))
          .collect(Collectors.toList());
    }

    public List<JobPost> jobs(String userId) {
        Learner l = require(userId);
        featureService.require(l, "jobs_referrals", "Job openings are not part of your programme.");
        return jobs.findAllByOrderByPostedAtDesc();
    }

    /** A learner's own notes against a chapter. Theirs alone, nobody else reads them. */
    public Map<String, Object> note(String userId, String chapterId) {
        Learner l = require(userId);
        return notes.findByLearnerIdAndChapterId(l.getId(), chapterId)
                .map(n -> Map.<String, Object>of("body", n.getBody() == null ? "" : n.getBody(),
                        "updatedAt", n.getUpdatedAt()))
                .orElse(Map.of("body", "", "updatedAt", ""));
    }

    public Map<String, Object> saveNote(String userId, String chapterId, String body) {
        Learner l = require(userId);
        ChapterNote n = notes.findByLearnerIdAndChapterId(l.getId(), chapterId)
                .orElseGet(ChapterNote::new);
        n.setLearnerId(l.getId());
        n.setChapterId(chapterId);
        n.setBody(body);
        n.setUpdatedAt(Instant.now());
        notes.save(n);
        return Map.of("saved", true, "updatedAt", n.getUpdatedAt());
    }

    /**
     * The session library, grouped the way a learner looks for it. Doubt clearing is
     * combined across batches, so it is not filtered by one; a recap is a series and
     * its parts stay together.
     */
    public Map<String, Object> skillList() {
        String raw = settings.get("onboarding.skills", "");
        List<String> list = raw.isBlank() ? List.of()
                : Arrays.stream(raw.split(","))
                    .map(String::trim).filter(x -> !x.isEmpty()).toList();
        return Map.of("skills", list);
    }

    public List<FormSection> formSections() {
        return formSections.findByActiveTrueOrderByPositionAsc();
    }

    public Map<String, Object> recordings(String userId) {
        return recordingService.libraryFor(require(userId));
    }

    /** Sessions attached to a topic, shown alongside its materials. */
    public List<Map<String, Object>> chapterRecordings(String userId, String chapterId) {
        return recordingService.forChapter(chapterId, require(userId));
    }

    public List<CaseStudy> caseStudies(String userId) {
        Learner l = require(userId);
        featureService.require(l, "case_studies", "Case studies are not part of your programme.");
        return caseStudies.findAll();
    }

    public List<ProgressCall> myCalls(String userId) {
        Learner l = require(userId);
        featureService.require(l, "biweekly_call",
                "Progress calls are not run on your track. Doubt clearing is where questions go.");
        return calls.findByLearnerIdOrderByScheduledForDesc(l.getId());
    }

    public List<MockRequest> myMocks(String userId) {
        return mocks.findByLearnerId(require(userId).getId());
    }

    public List<ProjectWork> myProjects(String userId) {
        return projects.findByLearnerId(require(userId).getId());
    }

    public List<Assignment> myAssignments(String userId) {
        return assignments.findByLearnerId(require(userId).getId());
    }

    public List<ResumeVersion> myResumes(String userId) {
        return resumes.findByLearnerIdOrderByVersionDesc(require(userId).getId());
    }

    public long daysSince(Instant then) {
        return then == null ? Long.MAX_VALUE : ChronoUnit.DAYS.between(then, Instant.now());
    }
}
