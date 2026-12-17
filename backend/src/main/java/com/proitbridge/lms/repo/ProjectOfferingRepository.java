package com.proitbridge.lms.repo;

import com.proitbridge.lms.domain.ProjectOffering;
import org.springframework.data.mongodb.repository.MongoRepository;

import java.util.Collection;
import java.util.List;

public interface ProjectOfferingRepository extends MongoRepository<ProjectOffering, String> {
    List<ProjectOffering> findByStatusInOrderByCreatedAtDesc(Collection<String> statuses);
    /* an array field: equality matches any element, so this is "offerings this mentor is on" */
    List<ProjectOffering> findByMentorIdsOrderByCreatedAtDesc(String mentorId);
}
