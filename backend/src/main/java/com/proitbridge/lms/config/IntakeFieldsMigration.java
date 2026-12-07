package com.proitbridge.lms.config;

import com.proitbridge.lms.domain.AppSetting;
import com.proitbridge.lms.domain.FormField;
import com.proitbridge.lms.repo.AppSettingRepository;
import com.proitbridge.lms.repo.FormFieldRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Set;

/**
 * The information form's basic and education questions, brought in line once.
 *
 * Form questions are data (FormFieldSeeder writes them only into an empty collection), so
 * changing the defaults in code does nothing for a database that already has its form.
 * This applies the agreed shape to such a database, once, guarded by a setting:
 *
 *   - email and contact number are read only, filled from the learner's record;
 *   - the WhatsApp number comes from the record when there is one (the form decides);
 *   - preferred language is English or Tamil;
 *   - highest qualification is a dropdown, year of graduation a year dropdown;
 *   - full name, city, state, language, qualification and year are required.
 *
 * Only questions that still exist are touched: one an admin deleted stays deleted. After
 * it has run, everything here is editable again under Super Admin, Information form, and
 * a restart does not undo those edits.
 */
@Component
public class IntakeFieldsMigration {

    private static final Logger log = LoggerFactory.getLogger(IntakeFieldsMigration.class);
    private static final String FLAG = "form.intakeFields.2026-12";

    /** Pipe separated, as FormFieldSeeder stores options. */
    public static final String LANGUAGES = "English|Tamil";
    public static final String QUALIFICATIONS = "10th|12th|Diploma|Bachelor's (BE / BTech)"
            + "|Bachelor's (BSc / BCA / BCom / BA / other)|Master's (ME / MTech / MSc / MCA / MBA / other)"
            + "|PhD|Other";

    /** section/key */
    public static final Set<String> READ_ONLY = Set.of("basic/email", "basic/phone");
    public static final Set<String> REQUIRED = Set.of(
            "basic/fullName", "basic/city", "basic/state", "basic/language",
            "education/qualification", "education/gradYear");

    private final FormFieldRepository fields;
    private final AppSettingRepository settings;

    public IntakeFieldsMigration(FormFieldRepository fields, AppSettingRepository settings) {
        this.fields = fields;
        this.settings = settings;
    }

    /** The options of a pipe separated list, as a list. */
    static List<String> options(String piped) {
        return List.of(piped.split("[|]"));
    }

    @EventListener(ApplicationReadyEvent.class)
    public void run() {
        if (settings.findById(FLAG).isPresent()) return;
        int changed = 0;
        for (String section : List.of("basic", "education")) {
            for (FormField f : fields.findBySectionKeyOrderByPositionAsc(section)) {
                String id = section + "/" + f.getKey();
                boolean touched = false;
                switch (id) {
                    case "basic/language" -> {
                        f.setType("CHOICE");
                        f.setOptions(options(LANGUAGES));
                        touched = true;
                    }
                    case "basic/whatsapp" -> {
                        f.setLabel("WhatsApp number");
                        f.setReadOnly(false);
                        touched = true;
                    }
                    case "education/qualification" -> {
                        f.setType("CHOICE");
                        f.setOptions(options(QUALIFICATIONS));
                        touched = true;
                    }
                    case "education/gradYear" -> {
                        f.setType("YEAR");
                        f.setOptions(List.of());
                        touched = true;
                    }
                    default -> { }
                }
                if (READ_ONLY.contains(id)) {
                    f.setReadOnly(true);
                    touched = true;
                }
                if (REQUIRED.contains(id)) {
                    f.setRequired(true);
                    touched = true;
                }
                if (touched) {
                    fields.save(f);
                    changed++;
                }
            }
        }
        AppSetting done = new AppSetting();
        done.setKey(FLAG);
        done.setValue("yes");
        settings.save(done);
        log.info("Information form: {} basic and education questions brought in line (language, "
                + "qualification and year dropdowns, record fields, required questions).", changed);
    }
}
