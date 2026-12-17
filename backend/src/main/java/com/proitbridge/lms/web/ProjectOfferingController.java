package com.proitbridge.lms.web;

import com.proitbridge.lms.domain.ProjectOffering;
import com.proitbridge.lms.repo.LearnerRepository;
import com.proitbridge.lms.security.CurrentUser;
import com.proitbridge.lms.service.ProjectOfferingService;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Map;

/**
 * Announced projects.
 *
 * Admins create, publish and cancel them and see every one. A mentor sees the ones they
 * are assigned to, and for those, like an admin, sees who joined, gives permission to
 * apply and removes learners (the service checks the assignment). Learners see every
 * published one, with whether they can apply, and apply.
 */
@RestController
public class ProjectOfferingController {

    private final ProjectOfferingService svc;
    private final LearnerRepository learners;
    private final CurrentUser current;

    public ProjectOfferingController(ProjectOfferingService svc, LearnerRepository learners, CurrentUser current) {
        this.svc = svc; this.learners = learners; this.current = current;
    }

    /* ------------------------------------------------------------------ admin */

    @GetMapping("/api/admin/offerings/options")
    public Map<String, Object> options() { return svc.options(); }

    /** The admin's own list of project categories. */
    @PostMapping("/api/admin/offerings/categories")
    public List<String> addCategory(@RequestBody Map<String, String> body) {
        return svc.addCategory(current.get(), body.get("name"));
    }

    @PostMapping("/api/admin/offerings/categories/remove")
    public List<String> removeCategory(@RequestBody Map<String, String> body) {
        return svc.removeCategory(current.get(), body.get("name"));
    }

    @GetMapping("/api/admin/offerings")
    public List<Map<String, Object>> adminList() { return svc.listForStaff(current.get()); }

    @GetMapping("/api/admin/offerings/sheet")
    public List<Map<String, Object>> adminSheet() { return svc.applicantSheet(current.get()); }

    @GetMapping("/api/admin/offerings/{id}")
    public Map<String, Object> adminOne(@PathVariable String id) { return svc.oneForStaff(current.get(), id); }

    @PostMapping("/api/admin/offerings")
    public ProjectOffering save(@RequestBody ProjectOffering body) { return svc.save(current.get(), body); }

    @PostMapping("/api/admin/offerings/{id}/publish")
    public ProjectOffering publish(@PathVariable String id) { return svc.publish(current.get(), id); }

    @PostMapping("/api/admin/offerings/{id}/cancel")
    public ProjectOffering cancel(@PathVariable String id, @RequestBody Map<String, String> body) {
        return svc.cancel(current.get(), id, body.get("reason"));
    }

    @GetMapping("/api/admin/offerings/{id}/people")
    public List<Map<String, Object>> adminPeople(@PathVariable String id) { return svc.people(current.get(), id); }

    @GetMapping("/api/admin/offerings/{id}/find-learners")
    public List<Map<String, Object>> adminFind(@PathVariable String id, @RequestParam(required = false) String q) {
        return svc.findLearners(current.get(), id, q);
    }

    @PostMapping("/api/admin/offerings/{id}/permit")
    public Map<String, Object> adminPermit(@PathVariable String id, @RequestBody Map<String, String> body) {
        return svc.permit(current.get(), id, body.get("learnerId"), body.get("reason"));
    }

    @PostMapping("/api/admin/offerings/{id}/revoke-permission")
    public Map<String, Object> adminRevoke(@PathVariable String id, @RequestBody Map<String, String> body) {
        return svc.revokePermission(current.get(), id, body.get("learnerId"), body.get("reason"));
    }

    @PostMapping("/api/admin/offerings/{id}/remove")
    public Map<String, Object> adminRemove(@PathVariable String id, @RequestBody Map<String, String> body) {
        return svc.remove(current.get(), id, body.get("learnerId"), body.get("reason"));
    }

    /* ----------------------------------------------------------------- mentor */

    @GetMapping("/api/mentor/offerings")
    public List<Map<String, Object>> mentorList() { return svc.listForStaff(current.get()); }

    @GetMapping("/api/mentor/offerings/sheet")
    public List<Map<String, Object>> mentorSheet() { return svc.applicantSheet(current.get()); }

    @GetMapping("/api/mentor/offerings/{id}")
    public Map<String, Object> mentorOne(@PathVariable String id) { return svc.oneForStaff(current.get(), id); }

    @GetMapping("/api/mentor/offerings/{id}/people")
    public List<Map<String, Object>> mentorPeople(@PathVariable String id) { return svc.people(current.get(), id); }

    @GetMapping("/api/mentor/offerings/{id}/find-learners")
    public List<Map<String, Object>> mentorFind(@PathVariable String id, @RequestParam(required = false) String q) {
        return svc.findLearners(current.get(), id, q);
    }

    @PostMapping("/api/mentor/offerings/{id}/permit")
    public Map<String, Object> mentorPermit(@PathVariable String id, @RequestBody Map<String, String> body) {
        return svc.permit(current.get(), id, body.get("learnerId"), body.get("reason"));
    }

    @PostMapping("/api/mentor/offerings/{id}/revoke-permission")
    public Map<String, Object> mentorRevoke(@PathVariable String id, @RequestBody Map<String, String> body) {
        return svc.revokePermission(current.get(), id, body.get("learnerId"), body.get("reason"));
    }

    @PostMapping("/api/mentor/offerings/{id}/remove")
    public Map<String, Object> mentorRemove(@PathVariable String id, @RequestBody Map<String, String> body) {
        return svc.remove(current.get(), id, body.get("learnerId"), body.get("reason"));
    }

    /* ---------------------------------------------------------------- learner */

    @GetMapping("/api/learner/offerings")
    public List<Map<String, Object>> learnerList() { return svc.listForLearner(learnerId()); }

    @GetMapping("/api/learner/offerings/{id}")
    public Map<String, Object> learnerOne(@PathVariable String id) { return svc.oneForLearner(learnerId(), id); }

    @PostMapping("/api/learner/offerings/{id}/apply")
    public Map<String, Object> apply(@PathVariable String id, @RequestBody(required = false) Map<String, String> body) {
        return svc.apply(learnerId(), id, body);
    }

    private String learnerId() {
        return learners.findByUserId(current.get().id())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "No learner record for this account."))
                .getId();
    }
}
